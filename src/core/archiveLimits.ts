/**
 * 压缩包资源限额，集中一份。
 *
 * 以前「512 MB 上限」散在 install.ts 里，条目数、单文件大小、目录深度完全没管。
 * 一个几十 KB 的 zip 可以声明 100 万个条目、或者 4 GB 的解压输出（zip bomb），
 * 解压时把内存和临时磁盘吃干净。限额必须在一个地方定义，预检和解压后复查都用它。
 *
 * 这些值是给「暗潮模组」这个场景定的：正常模组最大几十 MB、几百个文件，
 * 设成上限的几百倍仍然成立，不会误伤。
 */

export const ARCHIVE_LIMITS = {
  /** 单个归档最多多少条目（含目录条目） */
  maxEntries: 8000,
  /** 单个文件解压后的大小上限 */
  maxSingleFileBytes: 256 * 1024 * 1024,
  /** 整包解压后的总大小上限 */
  maxTotalBytes: 2 * 1024 * 1024 * 1024,
  /** 归档内的最大目录深度 */
  maxDepth: 24,
  /** 单条路径的最大长度 */
  maxPathLength: 220,
  /** 解压进程最长运行时间 */
  maxExtractMs: 120_000,
} as const;

export interface ArchiveEntryLike {
  path: string;
  bytes: number;
}

export interface LimitReport {
  ok: boolean;
  /** 给用户看的一句话原因；ok 时为 null */
  reason: string | null;
  entryCount: number;
  totalBytes: number;
}

function mb(n: number): string {
  return `${(n / 1024 / 1024).toFixed(0)} MB`;
}

/**
 * 统一检查一组条目。
 *
 * 调用时机有两个，缺一不可：
 * 1. 预检：解压前用归档目录里的声明大小判断，恶意包在这里就被拒
 * 2. 复查：解压后拿到真实字节数再判断，防止声明大小造假
 */
export function checkEntryLimits(entries: ArchiveEntryLike[]): LimitReport {
  let total = 0;

  if (entries.length > ARCHIVE_LIMITS.maxEntries) {
    return {
      ok: false,
      reason: `压缩包条目过多（${entries.length} > ${ARCHIVE_LIMITS.maxEntries}），已拒绝`,
      entryCount: entries.length,
      totalBytes: 0,
    };
  }

  for (const entry of entries) {
    const size = Number.isFinite(entry.bytes) && entry.bytes > 0 ? entry.bytes : 0;
    if (size > ARCHIVE_LIMITS.maxSingleFileBytes) {
      return {
        ok: false,
        reason: `单个文件 ${entry.path} 解压后 ${mb(size)}，超过上限 ${mb(ARCHIVE_LIMITS.maxSingleFileBytes)}`,
        entryCount: entries.length,
        totalBytes: total,
      };
    }
    const depth = entry.path.split('/').filter(Boolean).length;
    if (depth > ARCHIVE_LIMITS.maxDepth) {
      return {
        ok: false,
        reason: `目录层数过深：${entry.path}`,
        entryCount: entries.length,
        totalBytes: total,
      };
    }
    if (entry.path.length > ARCHIVE_LIMITS.maxPathLength) {
      return {
        ok: false,
        reason: `路径过长：${entry.path.slice(0, 60)}…`,
        entryCount: entries.length,
        totalBytes: total,
      };
    }
    total += size;
    if (total > ARCHIVE_LIMITS.maxTotalBytes) {
      return {
        ok: false,
        reason: `解压后总量超过 ${mb(ARCHIVE_LIMITS.maxTotalBytes)}，已拒绝`,
        entryCount: entries.length,
        totalBytes: total,
      };
    }
  }

  return { ok: true, reason: null, entryCount: entries.length, totalBytes: total };
}