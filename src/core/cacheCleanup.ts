/**
 * 「清理缓存」的固定边界。
 *
 * 这里只认白名单里的缓存类型与固定文件名，绝不接受渲染层传来的路径。
 * 用户数据（设置、密钥、N 网关联、手改信息、社区规则包、模组中文名库、回收站、
 * 离线翻译模型）一律不在这里，清缓存不可能碰到它们。
 */
export const CACHE_CLEANUP_KINDS = ['translation', 'covers', 'nexusMeta', 'updates', 'autoLink', 'logs'] as const;

export type CacheCleanupKind = (typeof CACHE_CLEANUP_KINDS)[number];
export type FileCacheKind = Exclude<CacheCleanupKind, 'logs'>;

/**
 * 各类可清理文件（都在 userData 根目录下）。
 * 带 .bak 的是原子写入留下的备份；translate-cache.backup.json 与 pick-cover-cache.json
 * 是旧版本留下的同类缓存，存在就顺手一起清掉。
 */
const CACHE_FILE_NAMES: Record<FileCacheKind, readonly string[]> = {
  translation: ['translate-cache.json', 'translate-cache.json.bak', 'translate-cache.backup.json'],
  covers: ['cover-cache.json', 'cover-cache.json.bak', 'pick-cover-cache.json', 'pick-cover-cache.json.bak'],
  nexusMeta: ['nexus-meta.json', 'nexus-meta.json.bak'],
  updates: ['update-cache.json', 'update-cache.json.bak'],
  autoLink: [
    'auto-link-misses.json',
    'auto-link-misses.json.bak',
    'auto-link-picks.json',
    'auto-link-picks.json.bak',
  ],
};

/** 归一化渲染层传来的类型列表：只保留白名单内、去重、维持界面的固定顺序 */
export function normalizeCacheCleanupKinds(raw: unknown): CacheCleanupKind[] {
  if (!Array.isArray(raw)) return [];
  const wanted = new Set<CacheCleanupKind>();
  for (const item of raw) {
    if (typeof item === 'string' && (CACHE_CLEANUP_KINDS as readonly string[]).includes(item)) {
      wanted.add(item as CacheCleanupKind);
    }
  }
  return CACHE_CLEANUP_KINDS.filter((kind) => wanted.has(kind));
}

export function cacheFileNames(kind: FileCacheKind): readonly string[] {
  return CACHE_FILE_NAMES[kind];
}