/**
 * 应用日志。
 *
 * 规范要求：分级、按天切分、UTF-8 带 BOM、不含隐私、界面有打开目录的入口 —— 这五条都在这里落地。
 *
 * 几个刻意的取舍：
 * - 按天切分但不删除历史。日志是排查事故的唯一线索，自己删等于把证据丢了；
 *   只给单个文件设上限（8 MB），满了就停写并留一句说明，避免磁盘被日志吃满。
 * - 内存里同时留最近 400 行，界面上的「日志」区块直接用它，不必每次读盘。
 * - 一切写入都经过 redact：key、secret 这类字段永远不落盘，哪怕调用方手滑传进来。
 */
import { appendFile, mkdir, readFile, readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

/** 单个日志文件的上限；超过就停写，别再涨 */
const MAX_BYTES = 8 * 1024 * 1024;
/** 内存里保留的行数，够界面看最近发生过什么 */
const MEMORY_LINES = 400;
/** 攒这么久写一次盘：下载进度那种高频日志不至于把磁盘打满 */
const FLUSH_MS = 400;

const LEVEL_LABEL: Record<LogLevel, string> = { debug: 'DEBUG', info: 'INFO ', warn: 'WARN ', error: 'ERROR' };

export interface LogLine {
  /** ISO 时间，界面按本地时区显示 */
  at: string;
  level: LogLevel;
  text: string;
}

/**
 * 打码。
 *
 * 两类要处理：N 网那种 `xxx=--yyy--zzz` 三段式 key，以及 URL / JSON 里 `apikey=xxx` 的写法。
 * 宁可多打一次码，也不能让用户把带密钥的日志贴出去。
 */
export function redact(text: string): string {
  return text
    // N 网 API Key：base64 段用 -- 串起来，整体至少 40 字符
    .replace(/[A-Za-z0-9+/]{16,}={0,2}(?:--[A-Za-z0-9+/=]{4,}){1,3}/g, '***key***')
    // 常见的 query / JSON 字段
    .replace(/((?:api[_-]?key|app[_-]?secret|secret|token|password)["']?\s*[:=]\s*["']?)([^"'&\s,}]{6,})/gi, '$1***');
}

/** 把任意 meta 压成一行文本；循环引用、函数、超长字符串都不许让日志崩掉 */
function stringifyMeta(meta: unknown): string {
  if (meta === undefined || meta === null) return '';
  if (typeof meta === 'string') return redact(meta);
  try {
    const seen = new WeakSet<object>();
    const text = JSON.stringify(meta, (_key, value: unknown) => {
      if (typeof value === 'object' && value !== null) {
        if (seen.has(value)) return '[循环]';
        seen.add(value);
      }
      if (typeof value === 'function') return '[函数]';
      return value;
    });
    if (!text) return '';
    // 单条 meta 超过 2 KB 就没必要全留，排查靠的是上下文不是体积
    return redact(text.length > 2048 ? `${text.slice(0, 2048)}…` : text);
  } catch {
    return '[无法序列化的附加信息]';
  }
}

function dayKey(at: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

function timeText(at: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${dayKey(at)} ${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())}.${String(at.getMilliseconds()).padStart(3, '0')}`;
}

export class Logger {
  readonly dir: string;
  /** 当前正在写的文件；跨天时切换 */
  #file = '';
  #day = '';
  #buffer: string[] = [];
  #timer: NodeJS.Timeout | null = null;
  #memory: LogLine[] = [];
  /** 当天文件已经写满，不再追加正文 */
  #capped = false;
  #ready: Promise<void>;

  constructor(dir: string) {
    this.dir = dir;
    this.#ready = mkdir(dir, { recursive: true }).then(() => undefined).catch(() => undefined);
  }

  get currentFile(): string {
    return this.#file || join(this.dir, `darktide-forge-${dayKey(new Date())}.log`);
  }

  debug(message: string, meta?: unknown): void {
    this.#write('debug', message, meta);
  }

  info(message: string, meta?: unknown): void {
    this.#write('info', message, meta);
  }

  warn(message: string, meta?: unknown): void {
    this.#write('warn', message, meta);
  }

  error(message: string, meta?: unknown): void {
    this.#write('error', message, meta);
  }

  /** 内存里的最近若干行，最新的在最后 */
  recent(limit = 200): LogLine[] {
    return this.#memory.slice(-Math.max(1, Math.min(limit, MEMORY_LINES)));
  }

  /** 立刻把缓冲刷到磁盘（退出前、崩溃前都要调） */
  async flush(): Promise<void> {
    if (this.#timer) {
      clearTimeout(this.#timer);
      this.#timer = null;
    }
    await this.#ready;
    const pending = this.#buffer;
    this.#buffer = [];
    if (pending.length === 0) return;

    const day = dayKey(new Date());
    if (day !== this.#day) {
      this.#day = day;
      this.#file = join(this.dir, `darktide-forge-${day}.log`);
      this.#capped = false;
    }

    const size = await stat(this.#file).then((s) => s.size).catch(() => 0);
    if (size > MAX_BYTES) {
      if (!this.#capped) {
        this.#capped = true;
        const note = `${timeText(new Date())} WARN  日志超过 ${MAX_BYTES / 1024 / 1024} MB，今日不再写入\n`;
        await appendFile(this.#file, note, 'utf8').catch(() => {});
      }
      return;
    }

    // 新建文件时补 BOM：不带 BOM 的 UTF-8 在 Windows 记事本里是乱码
    const prefix = size === 0 ? '\uFEFF' : '';
    await appendFile(this.#file, prefix + pending.join(''), 'utf8').catch(() => {});
  }

  /** 读当天文件的行，供「看更早的记录」用 */
  async readDay(limit = 500): Promise<string[]> {
    const file = join(this.dir, `darktide-forge-${dayKey(new Date())}.log`);
    const text = await readFile(file, 'utf8').catch(() => '');
    if (!text) return [];
    return text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean).slice(-limit);
  }

  /** 日志文件列表（新的在前），界面显示占用情况用 */
  async files(): Promise<{ name: string; bytes: number }[]> {
    const names = await readdir(this.dir).catch(() => [] as string[]);
    const out: { name: string; bytes: number }[] = [];
    for (const name of names) {
      if (!name.endsWith('.log')) continue;
      const info = await stat(join(this.dir, name)).catch(() => null);
      if (info?.isFile()) out.push({ name, bytes: info.size });
    }
    return out.sort((a, b) => b.name.localeCompare(a.name));
  }

  async totalBytes(): Promise<number> {
    const files = await this.files();
    return files.reduce((sum, f) => sum + f.bytes, 0);
  }

  /** 只删当天的日志文件：历史留着，但用户可能想清掉今天的噪音 */
  async clearToday(): Promise<void> {
    this.#memory = [];
    this.#buffer = [];
    await rm(join(this.dir, `darktide-forge-${dayKey(new Date())}.log`), { force: true }).catch(() => {});
  }

  /** 清空全部历史日志并丢掉尚未落盘的缓冲；返回实际删掉的文件数与字节数 */
  async clearAll(): Promise<{ files: number; bytes: number }> {
    if (this.#timer) {
      clearTimeout(this.#timer);
      this.#timer = null;
    }
    this.#buffer = [];
    this.#memory = [];
    this.#capped = false;
    await this.#ready;
    const files = await this.files();
    let removed = 0;
    let bytes = 0;
    for (const file of files) {
      try {
        await rm(join(this.dir, file.name), { force: true });
        removed++;
        bytes += file.bytes;
      } catch {
        // 个别文件被外部程序占用时跳过，其余日志照常清，统计按实际删掉的算
      }
    }
    return { files: removed, bytes };
  }

  #write(level: LogLevel, message: string, meta?: unknown): void {
    const at = new Date();
    const text = redact(String(message).replace(/\s*\r?\n\s*/g, ' ').trim());
    const extra = stringifyMeta(meta);
    const line = `${timeText(at)} ${LEVEL_LABEL[level]}  ${text}${extra ? ` ${extra}` : ''}`;

    this.#memory.push({ at: at.toISOString(), level, text: extra ? `${text} ${extra}` : text });
    if (this.#memory.length > MEMORY_LINES) this.#memory = this.#memory.slice(-MEMORY_LINES);

    this.#buffer.push(`${line}\n`);
    this.#timer ??= setTimeout(() => void this.flush(), FLUSH_MS);
  }
}