/**
 * Nexus Mods v1 REST 接口的薄封装。
 *
 * 只做三件事：拼 URL、把 HTTP 状态翻译成中文、把返回的 JSON 映射成界面要的字段。
 * 不在这里判断业务（能不能装、要不要付费），那些留给调用方，方便单测。
 *
 * 为什么字段一律走「防御式取值」：Nexus 各榜单接口返回的字段并不统一
 * （latest_added 没有 downloads，trending 没有 version），少一个字段就崩不值当。
 *
 * v1 的榜单接口只给固定 10 条、没有分页也没有搜索，所以「发现页」改用 v2 GraphQL：
 * 它支持 count/offset 分页、关键词过滤和多种排序（只读查询，免费账号的 key 也能用）。
 */

export const NEXUS_API = 'https://api.nexusmods.com/v1';
export const NEXUS_GRAPHQL = 'https://api.nexusmods.com/v2/graphql';
export const DARKTIDE_GAME = 'warhammer40kdarktide';
export const NEXUS_SITE = 'https://www.nexusmods.com';

export interface NexusUser {
  userId: number;
  name: string;
  isPremium: boolean;
  isSupporter: boolean;
}

export interface NexusMod {
  id: number;
  name: string;
  author: string | null;
  summary: string | null;
  version: string | null;
  pictureUrl: string | null;
  downloads: number;
  endorsements: number;
  updatedAt: string | null;
  pageUrl: string;
}

export interface NexusFile {
  fileId: number;
  name: string;
  version: string | null;
  category: string | null;
  fileName: string;
  sizeKb: number;
  uploadedAt: string | null;
}

export function nexusUrl(path: string, params: Record<string, string | number> = {}): string {
  const url = new URL(`${NEXUS_API}${path.startsWith('/') ? path : `/${path}`}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  return url.toString();
}

export function modPageUrl(modId: number): string {
  return `${NEXUS_SITE}/${DARKTIDE_GAME}/mods/${modId}`;
}

/** 状态码 → 人话。401 与 403 的区别最容易说错：401 是 key 不对，403 是账号权限不够 */
export function classifyHttpError(status: number, body: string): string {
  const snippet = body.slice(0, 160).replace(/\s+/g, ' ').trim();
  switch (status) {
    case 400:
      return `请求参数不对（400）${snippet ? `：${snippet}` : ''}`;
    case 401:
      return 'API Key 无效或已被吊销，去 Nexus 账号设置里重新生成一个';
    case 403:
      return '这个账号没有该操作的权限（403），多数情况是「直链下载」需要高级会员';
    case 404:
      return '模组或文件不存在（404），可能已被作者删除';
    case 429:
      return '请求太频繁，被 Nexus 限流了（429），等一会儿再试';
    default:
      if (status >= 500) return `Nexus 服务端出错（${status}），过一会儿再试`;
      return `请求失败（${status}）${snippet ? `：${snippet}` : ''}`;
  }
}

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

/** v1 的 uploaded_timestamp 是「秒」数字，这里统一换成 ISO 串，界面只负责格式化 */
function unixToIso(value: unknown): string | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN;
  if (!Number.isFinite(n) || n <= 0) return null;
  const d = new Date(n * 1000);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

const HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
};

/**
 * 站点把简介、名字里的 & 之类转义成实体了（"QoL&amp;Upgrades"）。
 * 单趟替换，避免 "&amp;lt;" 被解成 "<" 这种二次解码。
 */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (whole, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return whole;
      try {
        return String.fromCodePoint(code);
      } catch {
        return whole;
      }
    }
    const hit = HTML_ENTITIES[body.toLowerCase()];
    return hit ?? whole;
  });
}

/** 简介里混着 <br /> 和多余空白，卡片上一行一行全是断行，压成单行 */
function cleanText(value: string | null): string | null {
  if (value === null) return null;
  const flat = decodeEntities(value)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return flat === '' ? null : flat;
}

export function parseUser(json: unknown): NexusUser | null {
  if (!json || typeof json !== 'object') return null;
  const o = json as Record<string, unknown>;
  const name = str(o['name']);
  if (!name) return null;
  return {
    userId: num(o['user_id']),
    name,
    isPremium: o['is_premium'] === true,
    isSupporter: o['is_supporter'] === true,
  };
}

/** v1 用 snake_case、v2 GraphQL 用 camelCase，映射集中在这里免得两边各写一遍 */
function mapMod(o: Record<string, unknown>): NexusMod | null {
  const id = num(o['mod_id'] ?? o['modId'] ?? o['id']);
  const name = str(o['name']);
  if (!id || !name) return null;
  const picture = str(o['picture_url'] ?? o['pictureUrl']);
  return {
    id,
    name: decodeEntities(name),
    author: cleanText(str(o['author']) ?? str(o['uploaded_by'])),
    summary: cleanText(str(o['summary'])),
    version: str(o['version']),
    // 站点给的可能是相对路径，拼成绝对地址才能直接给 <img>
    pictureUrl: picture ? (picture.startsWith('http') ? picture : `${NEXUS_SITE}${picture}`) : null,
    downloads: num(o['mod_downloads'] ?? o['downloads']),
    endorsements: num(o['endorsement_count'] ?? o['endorsements']),
    updatedAt: str(o['updated_time']) ?? str(o['updated_timestamp']) ?? str(o['updatedAt']),
    pageUrl: modPageUrl(id),
  };
}

export function parseModList(json: unknown): NexusMod[] {
  if (!Array.isArray(json)) return [];
  const result: NexusMod[] = [];
  for (const raw of json) {
    if (!raw || typeof raw !== 'object') continue;
    const mod = mapMod(raw as Record<string, unknown>);
    if (mod) result.push(mod);
  }
  return result;
}

/** 收藏（N 网叫 tracked）的一条记录：哪个游戏下的哪个编号 */
export interface TrackedRef {
  modId: number;
  domain: string;
}

/**
 * GET /user/tracked_mods.json 返回的是跨游戏的大列表（玩过的每个游戏混在一起），
 * 只把「游戏域名 + 编号」取出来，筛暗潮交给调用方。
 */
export function parseTrackedList(json: unknown): TrackedRef[] {
  if (!Array.isArray(json)) return [];
  const out: TrackedRef[] = [];
  for (const raw of json) {
    if (!raw || typeof raw !== 'object') continue;
    const o = raw as Record<string, unknown>;
    const modId = num(o['mod_id'] ?? o['modId']);
    const domain = str(o['domain_name'] ?? o['domainName']);
    if (!modId || !domain) continue;
    out.push({ modId, domain });
  }
  return out;
}

/** v1 单个 mod 详情；收藏列表只给编号，卡片要的名字封面只能按编号逐个补 */
export function parseMod(json: unknown): NexusMod | null {
  if (!json || typeof json !== 'object') return null;
  return mapMod(json as Record<string, unknown>);
}

export function parseFileList(json: unknown): NexusFile[] {
  const files = (json as { files?: unknown })?.files;
  if (!Array.isArray(files)) return [];
  const result: NexusFile[] = [];
  for (const raw of files) {
    if (!raw || typeof raw !== 'object') continue;
    const o = raw as Record<string, unknown>;
    const fileId = num(o['file_id']);
    const name = str(o['name']);
    if (!fileId || !name) continue;
    result.push({
      fileId,
      name,
      version: str(o['version']),
      category: str(o['category_name']),
      fileName: str(o['file_name']) ?? '',
      sizeKb: num(o['size_kb']),
      uploadedAt: unixToIso(o['uploaded_timestamp']),
    });
  }
  return result;
}

/** 文件分类：主文件排前面，历史版本垫底，用户要先看到「现在该装哪个」 */
const FILE_CATEGORY_RANK: Record<string, number> = {
  MAIN: 0,
  OPTIONAL: 1,
  OLD_VERSION: 2,
  ARCHIVED: 3,
};

export function fileCategoryRank(category: string | null): number {
  return category ? (FILE_CATEGORY_RANK[category.toUpperCase()] ?? 1.5) : 1.5;
}

export function fileCategoryLabel(category: string | null): string {
  switch ((category ?? '').toUpperCase()) {
    case 'MAIN':
      return '主文件';
    case 'OPTIONAL':
      return '可选';
    case 'OLD_VERSION':
      return '旧版';
    case 'ARCHIVED':
      return '归档';
    default:
      return '文件';
  }
}

/** 分类优先，同类按上传时间倒序；不改原数组 */
export function sortFileList(files: NexusFile[]): NexusFile[] {
  return [...files].sort((a, b) => {
    const rank = fileCategoryRank(a.category) - fileCategoryRank(b.category);
    if (rank !== 0) return rank;
    return (b.uploadedAt ? Date.parse(b.uploadedAt) : 0) - (a.uploadedAt ? Date.parse(a.uploadedAt) : 0);
  });
}

export type NexusResult<T> =
  | { ok: true; data: T }
  /** body 保留原始响应：403 的「会员专享」要靠它判断，翻译后的中文里没有原文 */
  | { ok: false; error: string; status?: number; body?: string };

/** 发现页的排序方式。relevance 是「有关键词时按名字前缀/包含」的默认档，见下方映射 */
export type ModSortKey = 'downloads' | 'endorsements' | 'createdAt' | 'updatedAt';

export interface ModSearchQuery {
  keyword?: string;
  sort?: ModSortKey;
  offset?: number;
  count?: number;
}

/** GraphQL 里字符串要转义引号与反斜杠，否则用户搜个 `"` 就把查询拼坏了 */
function escapeGraphql(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/**
 * 手写查询串而不是引依赖：只查固定的几个字段，参数全部由这里控制，
 * 关键词走 WILDCARD（子串匹配，不区分大小写），空关键词就不带这个条件。
 */
export function buildModSearchQuery(options: ModSearchQuery = {}): string {
  const count = Math.max(1, Math.min(50, Math.round(options.count ?? 24)));
  const offset = Math.max(0, Math.round(options.offset ?? 0));
  const keyword = (options.keyword ?? '').trim();

  const filters = [`gameDomainName: { value: "${DARKTIDE_GAME}", op: EQUALS }`];
  if (keyword) filters.push(`name: { value: "${escapeGraphql(keyword)}", op: WILDCARD }`);

  const sortKey: ModSortKey = options.sort ?? 'downloads';

  return `query {
  mods(count: ${count}, offset: ${offset}, filter: { ${filters.join(', ')} }, sort: [{ ${sortKey}: { direction: DESC } }]) {
    totalCount
    nodes { modId name version author summary pictureUrl downloads endorsements updatedAt }
  }
}`;
}

export interface ModSearchResult {
  totalCount: number;
  mods: NexusMod[];
}

interface GraphqlEnvelope {
  data?: { mods?: { totalCount?: unknown; nodes?: unknown } };
  errors?: { message?: string }[];
}

/** GraphQL 的失败有两种：HTTP 非 200，和 200 但 body 里带 errors 数组 */
export function parseModSearch(json: unknown): NexusMod[] {
  const envelope = json as GraphqlEnvelope | null;
  const nodes = envelope?.data?.mods?.nodes;
  return parseModList(nodes);
}

export function totalCountOf(json: unknown): number {
  const envelope = json as GraphqlEnvelope | null;
  return num(envelope?.data?.mods?.totalCount);
}

export function graphqlErrorMessage(json: unknown): string | null {
  const envelope = json as GraphqlEnvelope | null;
  const first = envelope?.errors?.[0]?.message;
  return typeof first === 'string' && first ? first : null;
}

/** v2 GraphQL：POST 一个 { query } 到 /v2/graphql，认证方式与 v1 相同（apikey 头） */
export async function nexusGraphql<T = unknown>(
  query: string,
  apiKey: string,
  options: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<NexusResult<T>> {
  const doFetch = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 20000);

  try {
    const response = await doFetch(NEXUS_GRAPHQL, {
      method: 'POST',
      headers: { apikey: apiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ query }),
      signal: controller.signal,
    });

    const text = await response.text();
    if (!response.ok) {
      return { ok: false, status: response.status, error: classifyHttpError(response.status, text) };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      return { ok: false, error: '返回的不是 JSON，可能是网络中间页（代理/登录页）' };
    }

    const gqlError = graphqlErrorMessage(parsed);
    if (gqlError) return { ok: false, error: `Nexus 拒绝了查询：${gqlError}` };
    return { ok: true, data: parsed as T };
  } catch (err) {
    const e = err as Error;
    if (e.name === 'AbortError') return { ok: false, error: '请求超时，检查网络或代理' };
    return { ok: false, error: `网络请求失败：${e.message}` };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * v1 的请求入口：注入 fetch 便于测试；超时与网络错误都翻译成中文，
 * 不把 "fetch failed" 这种原样扔给用户。
 */
export async function nexusRequest<T = unknown>(
  path: string,
  apiKey: string,
  options: { fetchImpl?: typeof fetch; params?: Record<string, string | number>; timeoutMs?: number } = {},
): Promise<NexusResult<T>> {
  const doFetch = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);

  try {
    const response = await doFetch(nexusUrl(path, options.params), {
      headers: { apikey: apiKey, accept: 'application/json' },
      signal: controller.signal,
    });

    const text = await response.text();
    if (!response.ok) {
      return { ok: false, status: response.status, error: classifyHttpError(response.status, text), body: text };
    }

    try {
      return { ok: true, data: JSON.parse(text) as T };
    } catch {
      return { ok: false, error: '返回的不是 JSON，可能是网络中间页（代理/登录页）' };
    }
  } catch (err) {
    const e = err as Error;
    if (e.name === 'AbortError') return { ok: false, error: '请求超时，检查网络或代理' };
    return { ok: false, error: `网络请求失败：${e.message}` };
  } finally {
    clearTimeout(timer);
  }
}

/* ---------------- 账号配额 ----------------
 * N 网在每个响应头里回报当天的调用余量（x-rl-*）。这不是单独一个接口，
 * 所以借 users/validate 这个最轻的请求顺手把配额读出来 —— 一次调用两个用途。
 * 免费账号实测 daily-limit 20000 / hourly-limit 2000；会员档位更高，不写死。
 */
export interface NexusQuota {
  dailyLimit: number;
  dailyRemaining: number;
  dailyReset: string;
  hourlyLimit: number;
  hourlyRemaining: number;
  hourlyReset: string;
}

/** 响应头只给 UTC 字符串（`2026-12-12 17:40:24 +0000`），转成本地可读时间 */
export function formatQuotaReset(raw: string): string {
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})\s*([+-]\d{4})$/);
  if (!match) return raw;
  const [, y, mo, d, h, mi, s, zone] = match;
  const iso = `${y}-${mo}-${d}T${h}:${mi}:${s}${zone.slice(0, 3)}:${zone.slice(3)}`;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return raw;
  return at.toLocaleString('zh-CN', { hour12: false });
}

function headerNumber(headers: Headers, name: string): number | null {
  const raw = headers.get(name);
  if (raw === null) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export async function nexusQuota(
  apiKey: string,
  options: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<{ ok: boolean; quota?: NexusQuota; user?: NexusUser; message?: string }> {
  if (!apiKey) return { ok: false, message: '还没有填 API Key' };
  const doFetch = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);

  try {
    const response = await doFetch(nexusUrl('/users/validate'), {
      headers: { apikey: apiKey, accept: 'application/json' },
      signal: controller.signal,
    });
    const text = await response.text();
    if (!response.ok) {
      return { ok: false, message: classifyHttpError(response.status, text) };
    }

    let user: NexusUser | null = null;
    try {
      user = parseUser(JSON.parse(text) as unknown);
    } catch {
      user = null;
    }

    const dailyLimit = headerNumber(response.headers, 'x-rl-daily-limit');
    const dailyRemaining = headerNumber(response.headers, 'x-rl-daily-remaining');
    const hourlyLimit = headerNumber(response.headers, 'x-rl-hourly-limit');
    const hourlyRemaining = headerNumber(response.headers, 'x-rl-hourly-remaining');

    // 头里没有配额就不硬凑一个 0/0 的进度条，直接说明拿不到
    if (dailyLimit === null || dailyRemaining === null || hourlyLimit === null || hourlyRemaining === null) {
      return { ok: true, user: user ?? undefined, message: '接口这次没回报配额（响应头里没有 x-rl-*）' };
    }

    return {
      ok: true,
      user: user ?? undefined,
      quota: {
        dailyLimit,
        dailyRemaining,
        dailyReset: formatQuotaReset(response.headers.get('x-rl-daily-reset') ?? ''),
        hourlyLimit,
        hourlyRemaining,
        hourlyReset: formatQuotaReset(response.headers.get('x-rl-hourly-reset') ?? ''),
      },
    };
  } catch (err) {
    const e = err as Error;
    if (e.name === 'AbortError') return { ok: false, message: '请求超时，检查网络或代理' };
    return { ok: false, message: `网络请求失败：${e.message}` };
  } finally {
    clearTimeout(timer);
  }
}

/** 收藏列表：只拿「我这个暗潮账号收藏了哪些编号」 */
export async function nexusTrackedList(
  apiKey: string,
  options: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<NexusResult<TrackedRef[]>> {
  const result = await nexusRequest<unknown>('/user/tracked_mods.json', apiKey, options);
  if (!result.ok) return result;
  return { ok: true, data: parseTrackedList(result.data) };
}

/**
 * 加收藏 / 取消收藏。
 * N 网这两个接口形状不一样，别被文档带偏：
 * - 加：POST `/user/tracked_mods.json`，表单 `mod_id` + `domain_name`，返回 201
 * - 取消：DELETE `/user/tracked_mods.json?mod_id=&domain_name=`，返回 200
 * 试过 `/user/tracked_mods/{id}.json` 的 DELETE，是 404，别走那条路。
 */
export async function nexusSetTracked(
  apiKey: string,
  modId: number,
  tracked: boolean,
  options: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<NexusResult<null>> {
  const doFetch = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);
  const target = tracked
    ? nexusUrl('/user/tracked_mods.json')
    : nexusUrl('/user/tracked_mods.json', { mod_id: modId, domain_name: DARKTIDE_GAME });

  try {
    const response = await doFetch(target, {
      method: tracked ? 'POST' : 'DELETE',
      headers: tracked
        ? { apikey: apiKey, accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' }
        : { apikey: apiKey, accept: 'application/json' },
      // fetch 的 DELETE 带 body 会直接抛错，所以只有 POST 才放表单
      body: tracked ? new URLSearchParams({ mod_id: String(modId), domain_name: DARKTIDE_GAME }).toString() : undefined,
      signal: controller.signal,
    });
    const text = await response.text();
    if (!response.ok) {
      return { ok: false, status: response.status, error: classifyHttpError(response.status, text), body: text };
    }
    return { ok: true, data: null };
  } catch (err) {
    const e = err as Error;
    if (e.name === 'AbortError') return { ok: false, error: '请求超时，检查网络或代理' };
    return { ok: false, error: `网络请求失败：${e.message}` };
  } finally {
    clearTimeout(timer);
  }
}