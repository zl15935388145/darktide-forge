/**
 * 社区规则包在线检查与更新。
 *
 * 边界：
 * - 规则表是上游 Servo-Modquisitor 仓库里的 GPL-3.0 数据。这里只在运行时直接从上游
 *   raw URL 读取，不把规则表打进安装包、不在自己的服务器上镜像或转发；程序本身仍是 MIT。
 * - 网络、JSON 解析、字段校验任何一步失败都只返回错误，调用方据此保留本机旧规则。
 * - 24 小时节流与「游戏更新后检查」放在这里，方便单测；文件读写留给主进程。
 */
import { parseRules, type DarktideRules } from './modRules.ts';

export const RULES_UPSTREAM_RAW_URL =
  'https://raw.githubusercontent.com/xsSplater/Darktide-Servo-Modquisitor-2/main/SortingRules_and_ModDatabase/mandatory_obsolete_incompatible_dependencies.json';

export const RULES_AUTO_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

/** 上游规则表约 70 KB；16 MB 是防呆上限，避免上游异常时把整块响应读进内存 */
export const RULES_MAX_BYTES = 16 * 1024 * 1024;

/** 规则更新状态存在 userData 里，和规则表本体分开，方便单独读上次检查时间 */
export interface RulesUpdateState {
  lastCheckedAt: number;
  etag: string;
  lastModified: string;
  latestVersion: string;
  /** 上次成功检查时 Darktide.exe 的 mtime+size；变了说明游戏更新过 */
  gameStamp: string;
}

export const EMPTY_RULES_UPDATE_STATE: RulesUpdateState = {
  lastCheckedAt: 0,
  etag: '',
  lastModified: '',
  latestVersion: '',
  gameStamp: '',
};

/** 旧文件、坏文件都退回空状态，不抛错 */
export function parseRulesUpdateState(raw: unknown): RulesUpdateState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...EMPTY_RULES_UPDATE_STATE };
  const o = raw as Record<string, unknown>;
  return {
    lastCheckedAt:
      typeof o.lastCheckedAt === 'number' && Number.isFinite(o.lastCheckedAt) && o.lastCheckedAt >= 0
        ? o.lastCheckedAt
        : 0,
    etag: typeof o.etag === 'string' ? o.etag : '',
    lastModified: typeof o.lastModified === 'string' ? o.lastModified : '',
    latestVersion: typeof o.latestVersion === 'string' ? o.latestVersion : '',
    gameStamp: typeof o.gameStamp === 'string' ? o.gameStamp : '',
  };
}

/** 至少有一条真正能用得上的规则，才算选对了文件 / 拉对了上游 */
export function usableRulesCount(rules: DarktideRules): number {
  return (
    rules.load_order.length +
    rules.obsolete_mods.length +
    rules.incompatible_pairs.length +
    rules.dependencies.length
  );
}

function versionParts(value: string): number[] | null {
  const match = value.trim().match(/^v?(\d+(?:\.\d+)*)$/i);
  if (!match) return null;
  return match[1].split('.').map((part) => Number(part));
}

/**
 * 远程版本是否比本地新。
 *
 * 上游用 `4.3.0` 这种数字版本，按段比较；本地没导入（空串 / '0'）一律算需要更新。
 * 非数字版本退化成带数字感知的字符串比较，避免奇怪版本号把更新流程卡死。
 */
export function isNewerRulesVersion(remote: string, local: string): boolean {
  const r = remote.trim();
  const l = local.trim();
  if (!r) return false;
  if (!l || l === '0') return true;
  if (r === l) return false;

  const rp = versionParts(r);
  const lp = versionParts(l);
  if (rp && lp) {
    const len = Math.max(rp.length, lp.length);
    for (let i = 0; i < len; i += 1) {
      const a = rp[i] ?? 0;
      const b = lp[i] ?? 0;
      if (a !== b) return a > b;
    }
    return false;
  }
  return r.localeCompare(l, undefined, { numeric: true, sensitivity: 'base' }) > 0;
}

/** 把 stat 结果压成能比较的指纹；拿不到 exe 时返回空串 */
export function gameStampOf(info: { mtimeMs?: number; size?: number } | null | undefined): string {
  if (!info || typeof info.mtimeMs !== 'number' || !Number.isFinite(info.mtimeMs)) return '';
  const size = typeof info.size === 'number' && Number.isFinite(info.size) ? info.size : 0;
  return `${Math.round(info.mtimeMs)}:${size}`;
}

/**
 * 是否该检查规则更新。
 *
 * - force=true：用户手动点「检查更新」，不管节流；
 * - 从没成功检查过：检查；
 * - Darktide.exe 指纹变了（游戏更新 / 第一次设置目录）：检查；
 * - 距上次成功检查满 24 小时：检查。
 *
 * gameStamp 两边都是空串时算相等，不因为没设游戏目录反复触发。
 */
export function isRulesUpdateDue(
  state: RulesUpdateState,
  gameStamp: string,
  now: number,
  options: { force?: boolean; intervalMs?: number } = {},
): boolean {
  if (options.force) return true;
  if (!state.lastCheckedAt || state.lastCheckedAt <= 0) return true;
  if ((gameStamp || '') !== (state.gameStamp || '')) return true;
  const interval = options.intervalMs ?? RULES_AUTO_CHECK_INTERVAL_MS;
  return now - state.lastCheckedAt >= interval;
}

export async function readTextWithLimit(res: Response, maxBytes: number): Promise<{ ok: true; text: string } | { ok: false }> {
  const body = res.body;
  // 流式按字节计数：没有 Content-Length（chunked）时也不会先把超大响应整块读进内存
  if (body && typeof body.getReader === 'function') {
    const reader = body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false };
      }
      chunks.push(value);
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { ok: true, text: new TextDecoder().decode(merged) };
  }
  const text = await res.text();
  return Buffer.byteLength(text, 'utf8') > maxBytes ? { ok: false } : { ok: true, text };
}

export interface FetchUpstreamRulesOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  userAgent?: string;
  /** 只有本地规则和上次拉到的版本对得上时才带条件请求头 */
  etag?: string;
  lastModified?: string;
}

export type FetchUpstreamRulesResult =
  | { ok: true; notModified: true }
  | { ok: true; notModified: false; rules: DarktideRules; etag: string; lastModified: string }
  | { ok: false; message: string };

/**
 * 从上游 raw URL 拉规则表。
 *
 * 不抛异常：网络、超时、HTTP 状态、字段校验全部翻译成一条能展示的中文错误。
 * 304 表示本地已经是最新，不解析 body。
 */
export async function fetchUpstreamRules(options: FetchUpstreamRulesOptions = {}): Promise<FetchUpstreamRulesResult> {
  const doFetch = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': options.userAgent ?? 'darktide-forge',
  };
  if (options.etag) headers['If-None-Match'] = options.etag;
  if (options.lastModified) headers['If-Modified-Since'] = options.lastModified;

  try {
    let res: Response;
    try {
      res = await doFetch(RULES_UPSTREAM_RAW_URL, {
        headers,
        signal: controller.signal,
        cache: 'no-store',
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return { ok: false, message: '网络超时，稍后再试' };
      const detail = err instanceof Error ? err.message : String(err);
      const cause = err instanceof Error ? (err as Error & { cause?: unknown }).cause : undefined;
      const causeText = cause instanceof Error && cause.message ? `（${cause.message}）` : '';
      return { ok: false, message: `网络请求失败：${detail}${causeText}` };
    }

    if (res.status === 304) return { ok: true, notModified: true };
    if (!res.ok) return { ok: false, message: `上游返回 HTTP ${res.status}` };

    const declared = Number(res.headers.get('content-length') ?? '0');
    if (Number.isFinite(declared) && declared > RULES_MAX_BYTES) {
      return { ok: false, message: '上游返回的文件太大，不像是规则表' };
    }

    let text: string;
    try {
      const read = await readTextWithLimit(res, RULES_MAX_BYTES);
      if (!read.ok) return { ok: false, message: '上游返回的文件太大，不像是规则表' };
      text = read.text;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return { ok: false, message: '网络超时，稍后再试' };
      const detail = err instanceof Error ? err.message : String(err);
      return { ok: false, message: `读取上游响应失败：${detail}` };
    }

    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      return { ok: false, message: '上游返回的不是合法 JSON' };
    }

    const parsed = parseRules(raw);
    if (!parsed.ok) return { ok: false, message: `规则表格式不对：${parsed.message}` };
    if (usableRulesCount(parsed.rules) === 0) {
      return { ok: false, message: '上游规则表里没有可用的规则' };
    }

    return {
      ok: true,
      notModified: false,
      rules: parsed.rules,
      etag: res.headers.get('etag') ?? '',
      lastModified: res.headers.get('last-modified') ?? '',
    };
  } finally {
    clearTimeout(timer);
  }
}