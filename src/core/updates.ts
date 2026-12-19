/**
 * 模组更新检查。
 *
 * 这里只做纯计算：把「装的是什么版本」和「N 网上是什么版本」摆在一起，判断该不该提示升级。
 * 不碰网络也不碰磁盘，理由和其他 core 模块一样 —— 版本号比较的坑特别多，必须能脱离 Electron 反复测。
 *
 * 两个刻意的取舍：
 *
 * 1. 判「有新版」用宽松比较，不用严格 semver。N 网上作者的版本写法是 "1.13"、"v2.0.1"、
 *    "Update 3" 混着来，上严格解析器只会一路抛异常。这里的规则是：按 `.` `-` `_` 切段，
 *    数字段按数值比，其他段按字符串比，缺的段当 0。所以 "1.13.0" 和 "1.13" 判等，不会误报。
 *
 * 2. 只有「N 网比本地新」才提示。如果本地反而更新（用户装了测试版、或者作者把版本号往回改了），
 *    一律当已是最新 —— 宁可少提示，也不要怂恿用户去装一个旧包覆盖掉新的。
 */

export type UpdateKind = 'update' | 'current' | 'unknown';

/**
 * 「为什么查不出结论」的原因码。
 *
 * 这里刻意不拼中文句子：core 不认语言，界面拿这个码自己去翻。
 * 早先这里直接返回「N 网上是 1.0.2，本地没记下版本号」这种整句，英文界面下就成了夹生中文。
 */
export type UpdateNoteCode = 'missingOnNexus' | 'noLocalVersion';

/** 本地已安装、并且知道它来自 N 网哪个模组的一条记录 */
export interface VersionRef {
  folder: string;
  name: string;
  modId: number;
  /** 安装时记在 .forge-source.json 里的版本；免费账号从网页装的可能是 null */
  version: string | null;
}

export interface UpdateRow extends VersionRef {
  /** N 网当前的最新版本；查不到就是 null */
  latest: string | null;
  kind: UpdateKind;
  /** kind 为 unknown 时说明原因；界面按 noteCode 翻成当前语言 */
  noteCode: UpdateNoteCode | null;
  /** 这个模组在 N 网的最后更新时间，ISO 串 */
  updatedAt: string | null;
}

export interface ModInfo {
  modId: number;
  name: string | null;
  version: string | null;
  updatedAt: string | null;
  /** 模组封面图（已拼成绝对地址）；作者没传图就是 null */
  pictureUrl: string | null;
}

/** 站点给的封面可能是相对路径，拼成绝对地址才能直接喂给 <img> */
const NEXUS_SITE = 'https://www.nexusmods.com';

const SEPARATOR = /[.\-_+~\s]+/;

/** 去掉前缀 v、切段、丢掉空段；"v1.2.0-beta" → ['1','2','0','beta'] */
export function versionSegments(version: string): string[] {
  return version
    .trim()
    .replace(/^v/i, '')
    .split(SEPARATOR)
    .filter((part) => part !== '');
}

function isNumeric(part: string): boolean {
  return /^\d+$/.test(part);
}

/**
 * 版本比较：a 比 b 新返回 1，一样返回 0，a 比 b 旧返回 -1。
 *
 * 数字段按数值比（"10" > "9"，不能按字符串比，否则 10 会排在 9 前面）；
 * 非数字段按字典序，用来兜住 "1.0.0-beta" 这类没有统一规范的写法。
 */
export function compareVersions(a: string, b: string): number {
  const left = versionSegments(a);
  const right = versionSegments(b);
  const length = Math.max(left.length, right.length);

  for (let i = 0; i < length; i++) {
    // 缺的段当 0，这样 "1.13" 与 "1.13.0" 判等
    const x = left[i] ?? '0';
    const y = right[i] ?? '0';
    if (isNumeric(x) && isNumeric(y)) {
      const nx = Number(x);
      const ny = Number(y);
      if (nx !== ny) return nx > ny ? 1 : -1;
      continue;
    }
    // 一边是数字一边不是：按预发布语义，非数字的那边更旧。
    // 这样本地装 1.0.0、N 网上挂的是 1.0.0-beta 时，不会提示用户去下那个 beta。
    if (isNumeric(x) !== isNumeric(y)) return isNumeric(x) ? 1 : -1;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

/** 依据 N 网版本与本地版本给出结论 */
export function updateKind(
  latest: string | null,
  current: string | null,
): { kind: UpdateKind; noteCode: UpdateNoteCode | null } {
  if (!latest) return { kind: 'unknown', noteCode: 'missingOnNexus' };
  if (!current) return { kind: 'unknown', noteCode: 'noLocalVersion' };
  return compareVersions(latest, current) > 0
    ? { kind: 'update', noteCode: null }
    : { kind: 'current', noteCode: null };
}

/**
 * 界面上的排序：有新版排最前，其次是状态不明的，已是最新的垫底；同一档按名字排。
 *
 * 抽成独立函数是因为界面还有一处要排 —— 装完只重查了刚装的那几个目录，
 * 合并回旧列表后顺序会乱（旧行留在原位、新结论还在末尾），得按同一把尺子重排一次。
 */
export function sortUpdateRows(rows: UpdateRow[]): UpdateRow[] {
  const rank = (row: UpdateRow): number => (row.kind === 'update' ? 0 : row.kind === 'unknown' ? 1 : 2);
  return [...rows].sort((a, b) => {
    const diff = rank(a) - rank(b);
    return diff !== 0 ? diff : a.name.localeCompare(b.name, 'zh-Hans-CN');
  });
}

/**
 * 把本地记录和远端版本对齐成界面要的行。
 *
 * latestByMod 里没有这个 modId，说明这次没查到（网络失败 / 被限流），
 * 这种情况给 unknown 并说明原因，不要假装「已是最新」。
 */
export function planUpdates(refs: VersionRef[], latestByMod: Map<number, ModInfo | null>): UpdateRow[] {
  const rows = refs.map((ref) => {
    const info = latestByMod.get(ref.modId) ?? null;
    const latest = info?.version ?? null;
    const { kind, noteCode } = updateKind(latest, ref.version);
    return { ...ref, latest, kind, noteCode, updatedAt: info?.updatedAt ?? null };
  });
  return sortUpdateRows(rows);
}

/** 只留真正需要升级的那几条 */
export function pendingUpdates(rows: UpdateRow[]): UpdateRow[] {
  return rows.filter((row) => row.kind === 'update');
}

function pick(obj: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (obj[key] !== undefined && obj[key] !== null) return obj[key];
  }
  return undefined;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

/** 秒级时间戳 → ISO；拿不到就 null，界面显示「—」 */
function toIso(value: unknown): string | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN;
  if (!Number.isFinite(n) || n <= 0) return null;
  const date = new Date(n * 1000);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** v1 的 `/games/{game}/mods/{id}.json`；字段缺失时宁可返回 null 也不编造 */
export function parseModInfo(json: unknown): ModInfo | null {
  if (!json || typeof json !== 'object') return null;
  const obj = json as Record<string, unknown>;
  const modId = pick(obj, ['mod_id', 'modId', 'id']);
  if (typeof modId !== 'number' || !Number.isFinite(modId) || modId <= 0) return null;
  const picture = text(pick(obj, ['picture_url', 'pictureUrl']));
  return {
    modId,
    name: text(pick(obj, ['name'])),
    version: text(pick(obj, ['version'])),
    updatedAt: toIso(pick(obj, ['updated_timestamp', 'updatedTimestamp'])) ?? text(pick(obj, ['updated_time'])),
    pictureUrl: picture ? (picture.startsWith('http') ? picture : `${NEXUS_SITE}${picture}`) : null,
  };
}

/**
 * 从文件列表里挑「现在该装哪个」：主文件里上传时间最新的那个。
 * 没有主文件就返回 null —— 宁可让用户自己上网页挑，也不要瞎猜一个 OPTIONAL 包覆盖上去。
 */
export function pickMainFile<T extends { category: string | null; uploadedAt: string | null }>(files: T[]): T | null {
  const mains = files.filter((file) => (file.category ?? '').toUpperCase() === 'MAIN');
  if (mains.length === 0) return null;
  return mains.reduce((newest, file) => {
    const a = file.uploadedAt ? Date.parse(file.uploadedAt) : 0;
    const b = newest.uploadedAt ? Date.parse(newest.uploadedAt) : 0;
    return a > b ? file : newest;
  });
}