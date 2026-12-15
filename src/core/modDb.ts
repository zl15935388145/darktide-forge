/**
 * 外部模组数据库（N 网上 Servo-Modquisitor 那份 mod_database.json）。
 *
 * 为什么要它：本项目原来靠有道翻译把 `ModPerformanceMonitor` 翻成中文，
 * 一份要花一次额度、译文还不一定是圈内通用叫法。那份数据库里带作者自己
 * 维护的 `zh-hans` 名字（「性能监视器」这种），一条请求都不花。
 *
 * 这一层只做解析与校验：把外部 JSON 折成一张干净的表，坏数据一律丢掉而不是抛错 ——
 * 用户拿到的文件可能是旧版本、可能被手工改过，不能因此让界面起不来。
 */

/** 一条可用的模组资料；缺的字段给空串，界面按空串判断要不要显示 */
export interface ModDbEntry {
  /** mods/ 下的目录名，唯一的匹配键 */
  folder: string;
  /** 作者写的展示名（英文原名的来源） */
  name: string;
  /** 简体中文名；没有中文时为空 */
  zh: string;
  author: string;
  category: string;
  /** N 网模组页地址 */
  url: string;
}

export interface ModDbParseResult {
  ok: boolean;
  entries: ModDbEntry[];
  /** 数据库自称的版本号，只用于显示 */
  version: string;
  /** 失败原因或统计说明 */
  message: string;
}

/** 目录名上限：Windows 目录名最长 255，超过这个长度的必定是脏数据 */
const MAX_FOLDER = 120;
const MAX_TEXT = 200;
/** 一张表最多存这么多条：四万多条的库也够用了，再多说明文件不对 */
const MAX_ENTRIES = 50000;

/** 多语言字段可能是字符串，也可能是 { 'zh-hans': '…', en: '…' } */
function pickText(value: unknown, langs: string[]): string {
  if (typeof value === 'string') return value.trim().slice(0, MAX_TEXT);
  if (!value || typeof value !== 'object') return '';
  const box = value as Record<string, unknown>;
  for (const lang of langs) {
    const hit = box[lang];
    if (typeof hit === 'string' && hit.trim()) return hit.trim().slice(0, MAX_TEXT);
  }
  return '';
}

function pickRaw(value: unknown, max = MAX_TEXT): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/**
 * 解析 mod_database.json。
 *
 * 宽容到「只要 folder 存在就当一条」：中文名、作者、分类都是锦上添花，
 * 少几个字段不该让整个导入失败。
 */
export function parseModDatabase(raw: unknown): ModDbParseResult {
  const fail = (message: string): ModDbParseResult => ({ ok: false, entries: [], version: '', message });

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return fail('文件内容不是预期的 JSON 对象');
  }
  const root = raw as Record<string, unknown>;
  const list = root.mod_database;
  if (!Array.isArray(list)) return fail('文件里没有 mod_database 数组，可能不是 Servo 的模组数据库');
  if (list.length === 0) return fail('mod_database 是空的');

  const version = pickRaw(root.version, 32);
  const seen = new Set<string>();
  const entries: ModDbEntry[] = [];
  let skipped = 0;

  for (const item of list) {
    if (entries.length >= MAX_ENTRIES) break;
    if (!item || typeof item !== 'object') {
      skipped++;
      continue;
    }
    const row = item as Record<string, unknown>;
    const folder = pickRaw(row.folder, MAX_FOLDER);
    if (!folder || folder.includes('/') || folder.includes('\\') || folder === '.' || folder === '..') {
      skipped++;
      continue;
    }
    // 同名目录只留第一条：数据库里偶尔会出现同一目录的两份记录
    const key = folder.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    entries.push({
      folder,
      name: pickText(row.name, ['en', 'english']),
      zh: pickText(row.name, ['zh-hans', 'zh-hant', 'zh', 'zh-cn', 'zh-tw', 'chinese']),
      author: pickRaw(row.author),
      category: pickRaw(row.category, 60),
      url: pickRaw(row.url, 300),
    });
  }

  if (entries.length === 0) return fail(`读到了 ${list.length} 条记录，但没有一条带合法的 folder 字段`);

  const withZh = entries.filter((e) => e.zh).length;
  const message = skipped > 0
    ? `导入 ${entries.length} 条（跳过 ${skipped} 条无效记录），其中 ${withZh} 条带中文名`
    : `导入 ${entries.length} 条，其中 ${withZh} 条带中文名`;

  return { ok: true, entries, version, message };
}

/**
 * 把条目折成两张查找表：目录名 → 中文名、展示名 → 中文名。
 *
 * 两张都要，是因为顺序文件里写目录名（SoloPlay），扫盘拿到的却是作者写的展示名
 * （Solo Play）。只按一种键查，总有一半地方还是英文。
 */
export function nameMapsOf(entries: ModDbEntry[]): {
  byFolder: Record<string, string>;
  byName: Record<string, string>;
} {
  const byFolder: Record<string, string> = {};
  const byName: Record<string, string> = {};
  for (const e of entries) {
    if (!e.zh) continue;
    byFolder[e.folder.toLowerCase()] = e.zh;
    if (e.name) byName[e.name.toLowerCase()] = e.zh;
  }
  return { byFolder, byName };
}

/** 依赖页里「去 N 网搜」用的地址：库里直接给了模组页就直接用 */
export function modPageOf(entries: ModDbEntry[], folder: string): string | null {
  const key = folder.toLowerCase();
  const hit = entries.find((e) => e.folder.toLowerCase() === key);
  return hit?.url ? hit.url : null;
}