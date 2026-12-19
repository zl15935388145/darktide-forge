/**
 * 离线翻译引擎的主进程封装。
 *
 * 为什么要单独一个文件：transformers.js 与 onnxruntime 加起来上百 MB，加载也慢，
 * 只在上面的配置真的用到离线引擎时才 import。放在 core 里会让纯逻辑测试被迫加载
 * 原生模块，所以 electron 相关的部分留在 main 这一层。
 *
 * 模型存放：userData/offline-model/<模型名>/… ，不进安装包（包体已经够大了），
 * 首次使用时从镜像下载一次，之后完全离线。
 */
import { app } from 'electron';
import { existsSync, readdirSync, statSync } from 'node:fs';
import type { Dirent } from 'node:fs';
import { join } from 'node:path';
import {
  OFFLINE_MODEL_ID,
  OFFLINE_READY_MIN_BYTES,
  OFFLINE_REMOTE_HOSTS,
  tidyOfflineTranslation,
  type OfflineState,
  type OfflineStatus,
} from '../core/offlineTranslate.ts';
type LogFn = (message: string, meta?: unknown) => void;

/**
 * 日志函数由 index.ts 注入。
 * 那边有现成的脱敏 + 落盘逻辑，这里再引一份只会让日志文件出现两种格式。
 */
const log: { info: LogFn; warn: LogFn; error: LogFn } = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

export function setOfflineLogger(next: { info: LogFn; warn: LogFn; error: LogFn }): void {
  log.info = next.info;
  log.warn = next.warn;
  log.error = next.error;
}

/** pipeline 实例。加载完一直留着：模型 100 MB 级，反复加载没法用 */
let pipe: ((text: string, options?: Record<string, unknown>) => Promise<Array<{ translation_text: string }>>) | null =
  null;
let state: OfflineState = 'missing';
let progress = -1;
let bytes = 0;
let message = '';
let loading: Promise<void> | null = null;
/** 状态变化时往外推一份，渲染层据此画进度条 */
let listener: ((status: OfflineStatus) => void) | null = null;

export function modelDir(): string {
  return join(app.getPath('userData'), 'offline-model');
}

function emit(): void {
  listener?.(status());
}

/** 注册状态变化的回调（主进程启动时接到 BrowserWindow 上） */
export function onOfflineStatusChange(fn: ((status: OfflineStatus) => void) | null): void {
  listener = fn;
}

/**
 * 扫模型目录。用「onnx 总大小」判断是否可用，
 * 因为下载中断会留下几百 KB 到几 MB 的残缺权重，那种不能算就绪。
 *
 * 结果缓存 1.5 秒：进度事件、诊断、状态查询会连续调用 status()，每次都同步递归 stat
 * 上百 MB 的模型目录纯属浪费；下载结束和移除模型时强制重新扫。
 */
let scanCache: { ready: boolean; bytes: number; at: number } | null = null;
const SCAN_CACHE_MS = 1500;
function scanModel(force = false): { ready: boolean; bytes: number } {
  if (!force && scanCache && Date.now() - scanCache.at < SCAN_CACHE_MS) return scanCache;
  const root = join(modelDir(), OFFLINE_MODEL_ID);
  if (!existsSync(root)) {
    scanCache = { ready: false, bytes: 0, at: Date.now() };
    return scanCache;
  }

  let total = 0;
  let onnxBytes = 0;
  const walk = (dir: string, depth: number): void => {
    if (depth > 4) return; // 目录结构固定，防一手异常深的递归
    let entries: Dirent[];
    try {
      // 显式标 Dirent<string>：node 的类型默认泛型是 NonSharedBuffer，路径就拼不起来了
      entries = readdirSync(dir, { withFileTypes: true }) as Dirent[];
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full, depth + 1);
        continue;
      }
      try {
        const size = statSync(full).size;
        total += size;
        if (entry.name.endsWith('.onnx')) onnxBytes += size;
      } catch {
        // 正在写入的文件偶发读不到，忽略即可，下次扫描还会再算
      }
    }
  };
  walk(root, 0);
  scanCache = { ready: onnxBytes >= OFFLINE_READY_MIN_BYTES, bytes: total, at: Date.now() };
  return scanCache;
}

export function status(): OfflineStatus {
  const scanned = scanModel();
  bytes = Math.max(scanned.bytes, bytes);
  // 模型已在磁盘上、但这次运行还没加载：仍算 ready —— 加载是秒级的，界面不必区分
  if (state !== 'downloading' && state !== 'error') {
    state = scanned.ready ? 'ready' : 'missing';
  }
  return { state, progress, bytes, message, dir: modelDir() };
}

/** 是不是已经能直接翻了（模型在磁盘上） */
export function isReady(): boolean {
  return Boolean(pipe) || scanModel().ready;
}

/**
 * 加载模型。三种情况会走到这里：首次下载、从磁盘加载、上次失败后重试。
 * 并发调用共用同一个 Promise，避免同时初始化两份 pipeline。
 */
export function ensureLoaded(): Promise<void> {
  if (pipe) return Promise.resolve();
  if (loading) return loading;

  loading = (async () => {
    const before = scanModel();
    state = 'downloading';
    progress = before.ready ? -1 : 0;
    message = before.ready ? '正在加载离线模型…' : '正在下载离线模型…';
    emit();

    if (!before.ready) log.info('离线翻译：开始下载模型', { dir: modelDir() });

    const mod = await import('@huggingface/transformers');
    const { pipeline, env } = mod;
    env.cacheDir = modelDir();
    env.allowRemoteModels = true;

    let lastError: Error | null = null;
    for (const host of OFFLINE_REMOTE_HOSTS) {
      env.remoteHost = host;
      try {
        let lastEmitAt = 0;
        const created = await pipeline('translation', OFFLINE_MODEL_ID, {
          dtype: 'q8',
          progress_callback: (p: { status?: string; progress?: number; file?: string }) => {
            if (p?.status === 'progress' && typeof p.progress === 'number') {
              progress = Math.max(0, Math.min(100, Math.round(p.progress)));
              message = `正在下载 ${p.file ?? ''} ${progress}%`.trim();
              // 下载时分片回调很密：每 100ms 推一次进度就够画进度条了
              const now = Date.now();
              if (now - lastEmitAt >= 100) {
                lastEmitAt = now;
                emit();
              }
            }
          },
        });
        pipe = created as unknown as typeof pipe;
        lastError = null;
        const after = scanModel(true);
        bytes = after.bytes;
        state = 'ready';
        progress = 100;
        message = '';
        emit();
        log.info('离线翻译：模型就绪', { dir: modelDir(), bytes: after.bytes });
        return;
      } catch (err) {
        lastError = err as Error;
        // 镜像挂了就换官方源再试一次；两个都不通才真的失败
        log.warn('离线翻译：模型加载失败，换下一个源', { host, error: lastError.message });
      }
    }

    state = 'error';
    progress = -1;
    message = `离线模型加载失败：${lastError?.message ?? '未知原因'}`;
    emit();
    log.error('离线翻译：模型加载彻底失败', { dir: modelDir(), error: message });
    throw lastError ?? new Error(message);
  })().finally(() => {
    loading = null;
  });

  return loading;
}

/**
 * 翻一段文本。调用方负责分段与串行（模型不是线程安全的，
 * 并发调用只会互相拖慢，没有吞吐收益）。
 */
export async function translateOffline(text: string): Promise<string> {
  await ensureLoaded();
  if (!pipe) throw new Error('离线模型没有加载成功');
  const input = text.trim();
  if (!input) return '';
  const out = await pipe(input, { max_new_tokens: 512 });
  const translated = out?.[0]?.translation_text ?? '';
  return tidyOfflineTranslation(translated, input);
}

/** 给「移除模型」用：先把内存里的实例丢掉，再删目录 */
export function dispose(): void {
  pipe = null;
  scanCache = null;
  state = 'missing';
  progress = -1;
  bytes = 0;
  message = '';
  emit();
}