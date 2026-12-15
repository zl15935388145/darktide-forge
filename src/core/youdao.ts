/**
 * 有道智云文本翻译接入。
 *
 * 放在主进程调用：密钥不进渲染进程，也就不会被 webview 里的任何脚本取到。
 * 签名规则（v3）：sha256(应用ID + input + salt + curtime + 应用密钥)，
 * 其中 input 在 q ≤ 20 字符时就是 q 本身，超过 20 取「前 10 + q 长度 + 后 10」。
 * 官方文档：https://ai.youdao.com/DOCSIRMA/html/trans/api/wbfy/index.html
 */
import { createHash, randomUUID } from 'node:crypto';

export const YOUDAO_ENDPOINT = 'https://openapi.youdao.com/api';
/** 官方默认单次上限 5000 字符；留点余量给 HTML 实体与编码膨胀 */
export const MAX_QUERY_CHARS = 4500;

export interface TranslateOptions {
  appKey: string;
  appSecret: string;
  q: string;
  from?: string;
  to?: string;
  fetchImpl?: typeof fetch;
}

export interface TranslateResult {
  ok: boolean;
  translation?: string;
  errorCode?: string;
  /** 已翻译成人话的失败原因，可以直接显示在界面上 */
  message?: string;
  /** 原始响应片段，写日志用，不含密钥 */
  raw?: string;
}

export const ERROR_MESSAGES: Record<string, string> = {
  '0': '成功',
  '101': '缺少必填参数',
  '102': '不支持的语言类型',
  '103': '翻译文本过长，需要分段',
  '108': '应用 ID 无效：确认填的是应用 ID 而不是应用密钥，且应用已绑定文本翻译实例',
  '110': '当前应用没有开通文本翻译服务，去控制台绑定实例',
  '111': '开发者账号无效',
  '202': '签名校验失败：检查应用密钥是否复制完整、首尾是否有空格、文本是否为 UTF-8',
  '203': '调用 IP 不在白名单内',
  '206': '时间戳无效：本机时间与标准时间偏差过大，校正系统时间后重试',
  '207': '重放请求：salt 必须每次唯一（用 UUID），不要复用',
  '302': '翻译查询失败，稍后重试',
  '401': '账户欠费，体验金或余额已耗尽',
  '411': '访问频率受限，降低并发后重试',
  '503': '服务暂时不可用',
};

export function inputFor(q: string): string {
  // 注意这里用的是「字符」不是字节，但从 JS 侧取长度天然是 UTF-16 单元；
  // 有道对中文的判定同样按字符数，实测一致，先按字符处理。
  if (q.length <= 20) return q;
  return q.slice(0, 10) + q.length + q.slice(-10);
}

export function makeSign(appKey: string, q: string, salt: string, curtime: string, appSecret: string): string {
  return createHash('sha256').update(appKey + inputFor(q) + salt + curtime + appSecret, 'utf8').digest('hex');
}

export function uniqueSalt(): string {
  return randomUUID();
}

export function currentCurtime(now = Date.now()): string {
  return String(Math.floor(now / 1000));
}

export async function translateText(options: TranslateOptions): Promise<TranslateResult> {
  const { appKey, appSecret, q } = options;
  if (!appKey || !appSecret) {
    return { ok: false, message: '还没配置应用 ID 与应用密钥' };
  }
  if (!q.trim()) {
    return { ok: false, message: '文本为空，跳过翻译' };
  }

  const from = options.from ?? 'auto';
  const to = options.to ?? 'zh-CHS';
  const salt = uniqueSalt();
  const curtime = currentCurtime();
  const body = new URLSearchParams({
    q,
    from,
    to,
    appKey,
    salt,
    sign: makeSign(appKey, q, salt, curtime, appSecret),
    signType: 'v3',
    curtime,
  });

  const doFetch = options.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch(YOUDAO_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    return { ok: false, message: `网络请求失败：${(err as Error).message}` };
  }

  if (!res.ok) {
    return { ok: false, message: `服务返回 HTTP ${res.status}`, raw: await res.text().catch(() => '') };
  }

  const json = (await res.json().catch(() => null)) as
    | { errorCode?: string; translation?: string[]; query?: string }
    | null;

  if (!json) return { ok: false, message: '响应不是合法 JSON' };

  const code = json.errorCode ?? 'unknown';
  if (code !== '0') {
    return {
      ok: false,
      errorCode: code,
      message: ERROR_MESSAGES[code] ?? `翻译失败（错误码 ${code}）`,
      raw: JSON.stringify(json).slice(0, 500),
    };
  }

  const translation = json.translation?.[0];
  if (!translation) return { ok: false, errorCode: code, message: '返回成功但没有译文' };
  return { ok: true, translation, errorCode: code };
}

/**
 * 分段：优先按空行切段落，其次按句号切，最后硬切。
 * 直接按字符硬切会把句子劈成两半，机翻出来前后不连贯，用户一眼能看出来。
 */
export function splitForTranslate(text: string, limit = MAX_QUERY_CHARS): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (normalized.length <= limit) return normalized ? [normalized] : [];

  const paragraphs = normalized.split(/\n{2,}/);
  const chunks: string[] = [];
  let current = '';

  const push = () => {
    if (current.trim()) chunks.push(current.trim());
    current = '';
  };

  for (const para of paragraphs) {
    if (para.length > limit) {
      push();
      const sentences = para.split(/(?<=[.!?。！？])\s*/);
      for (const s of sentences) {
        if (s.length > limit) {
          push();
          for (let i = 0; i < s.length; i += limit) chunks.push(s.slice(i, i + limit));
          continue;
        }
        if ((current + s).length > limit) push();
        current += s;
      }
      push();
      continue;
    }
    if ((current + '\n\n' + para).length > limit) push();
    current += (current ? '\n\n' : '') + para;
  }
  push();
  return chunks;
}

export interface TranslateCache {
  get(key: string): Promise<string | null> | string | null;
  set(key: string, value: string): Promise<void> | void;
}

export function cacheKey(q: string, to: string): string {
  return createHash('sha256').update(`${to}\u0000${q}`, 'utf8').digest('hex');
}

/** 带缓存的长文本翻译：命中缓存不花钱，同一个模组反复看描述是常态 */
export async function translateCached(
  text: string,
  options: Omit<TranslateOptions, 'q'>,
  cache: TranslateCache,
  to = options.to ?? 'zh-CHS',
): Promise<TranslateResult> {
  const key = cacheKey(text, to);
  const hit = await cache.get(key);
  if (hit) return { ok: true, translation: hit, errorCode: '0' };

  const chunks = splitForTranslate(text);
  const parts: string[] = [];
  for (const chunk of chunks) {
    const r = await translateText({ ...options, q: chunk, to });
    if (!r.ok) return r;
    parts.push(r.translation ?? '');
  }

  const merged = parts.join('\n\n');
  if (merged) await cache.set(key, merged);
  return { ok: true, translation: merged, errorCode: '0' };
}