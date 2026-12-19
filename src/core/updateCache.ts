/**
 * 「上次检查更新」的结果快照。
 *
 * 起因（issue #2 第 3 条）：「未关联」「有更新」两个标记原来只活在渲染进程的内存里，
 * 关掉再开就全没了，必须手点一次「检查更新」才回来 —— 而启动时自动检查默认是关的
 * （一次检查要按模组数烧 N 网配额）。可「有没有 N 网链接」和「上次比出来的版本」
 * 都是已经算过的东西，没有理由每次都重算。
 *
 * 所以主进程把每次全量检查的结果落一份到 userData/update-cache.json，
 * 界面启动时先把它铺回来，联网检查只负责覆盖。
 *
 * 这个文件只做结构校验：缓存文件在 AppData 里，用户可能手改坏、旧版本也可能留下
 * 字段不全的旧格式，读的时候一律按「不认识的当没有」处理，绝不让它把界面搞崩。
 */
import type { UpdateKind, UpdateNoteCode, UpdateRow } from './updates.ts';

export interface UpdateCache {
  /** 这份结果是什么时候算出来的（毫秒时间戳） */
  checkedAt: number;
  rows: UpdateRow[];
  /** 没有 N 网链接、版本查不了的目录名 */
  skippedFolders: string[];
  /** 那次检查附带的说明，界面上「上次检查」旁边会原样显示 */
  message: string | null;
}

const KINDS: UpdateKind[] = ['update', 'current', 'unknown'];

function isKind(value: unknown): value is UpdateKind {
  return typeof value === 'string' && (KINDS as string[]).includes(value);
}

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

const NOTE_CODES: UpdateNoteCode[] = ['missingOnNexus', 'noLocalVersion'];

/**
 * 原因码校验。老缓存里存的是整句中文（没有 noteCode 字段），
 * 这里按「有 latest 说明 N 网查得到、只是本地没版本号」反推出对应码，免得升级后提示变空。
 */
function noteCodeOf(row: Record<string, unknown>, kind: UpdateKind, latest: string | null): UpdateNoteCode | null {
  const raw = row.noteCode;
  if (typeof raw === 'string' && (NOTE_CODES as string[]).includes(raw)) return raw as UpdateNoteCode;
  if (kind !== 'unknown') return null;
  return latest ? 'noLocalVersion' : 'missingOnNexus';
}

/** 单行校验：字段类型不对、编号不合法就整行丢掉，宁可少一行也不要半条坏数据 */
function normalizeRow(value: unknown): UpdateRow | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const folder = typeof row.folder === 'string' ? row.folder.trim() : '';
  const modId = typeof row.modId === 'number' ? row.modId : Number(row.modId);
  if (!folder || !Number.isSafeInteger(modId) || modId <= 0) return null;
  if (!isKind(row.kind)) return null;
  const latest = asString(row.latest);
  return {
    folder,
    name: typeof row.name === 'string' && row.name ? row.name : folder,
    modId,
    version: asString(row.version),
    latest,
    kind: row.kind,
    noteCode: noteCodeOf(row, row.kind, latest),
    updatedAt: asString(row.updatedAt),
  };
}

/** 读缓存时用：结构不对就返回 null，调用方按「没有缓存」处理 */
export function sanitizeUpdateCache(value: unknown): UpdateCache | null {
  if (!value || typeof value !== 'object') return null;
  const cache = value as Record<string, unknown>;
  const checkedAt = typeof cache.checkedAt === 'number' ? cache.checkedAt : 0;
  if (!Number.isFinite(checkedAt) || checkedAt <= 0) return null;
  if (!Array.isArray(cache.rows)) return null;

  const rows: UpdateRow[] = [];
  for (const raw of cache.rows) {
    const row = normalizeRow(raw);
    if (row) rows.push(row);
  }
  const skippedFolders = Array.isArray(cache.skippedFolders)
    ? cache.skippedFolders.filter((f): f is string => typeof f === 'string' && f.trim() !== '')
    : [];
  return {
    checkedAt,
    rows,
    skippedFolders,
    message: typeof cache.message === 'string' && cache.message ? cache.message : null,
  };
}

/**
 * 按磁盘上还在的目录裁一遍。
 *
 * 卸载掉、换了游戏目录之后，旧目录名留在缓存里既不会显示也不会自己消失；
 * 更要紧的是不能让「可更新」的数量把已经不存在的模组算进去。
 */
export function pruneUpdateCache(cache: UpdateCache, aliveFolders: Iterable<string>): UpdateCache {
  const alive = new Set([...aliveFolders].map((folder) => folder.toLowerCase()));
  return {
    ...cache,
    rows: cache.rows.filter((row) => alive.has(row.folder.toLowerCase())),
    skippedFolders: cache.skippedFolders.filter((folder) => alive.has(folder.toLowerCase())),
  };
}