/**
 * 文件夹形态的模组。
 *
 * 为什么需要这一份：Nexus 上发的是压缩包，但 B 站 up 主整理的整合包、以及
 * 手动解压出来的 mods 目录，基本都是「一堆文件夹」。以前拖文件夹进来只会被
 * 一句「请拖压缩包」挡回去，用户还得自己再压一遍。
 *
 * 这里只做三件事：
 * 1. 判断一个目录「像不像模组」（根上有 *.mod 或 info.json）；
 * 2. 在一个目录里找出所有模组目录 —— 支持套了一层的整合包（XXX/mods/模组…）；
 * 3. 扫描 / 复制目录树，并且带上文件数、体积、层数上限。
 *
 * 上限不是洁癖：拖错目录（比如整个游戏盘）时，没有上限会把 C 盘读穿，
 * 也会在磁盘上复制出几万个文件。
 */
import { copyFile, mkdir, readdir, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export interface FolderLimits {
  /** 最多复制多少个文件 */
  maxFiles: number;
  /** 最多复制多少字节 */
  maxBytes: number;
  /** 目录层数上限（相对被拖进来的那一层算） */
  maxDepth: number;
}

/** 暗潮模组都很小：整合包级别的 2 万个文件 / 4 GB 足够，再大多半是拖错了 */
export const FOLDER_LIMITS: FolderLimits = {
  maxFiles: 20000,
  maxBytes: 4 * 1024 * 1024 * 1024,
  maxDepth: 24,
};

/** 整合包可能套一层 mods/，再往里两三层就够；超过了多半是拖错目录 */
export const CONTAINER_SCAN_DEPTH = 3;

/** 找模组目录时最多看这么多个目录，避免拖了个盘符进来就卡死 */
export const CONTAINER_SCAN_DIRS = 2000;

/** 这些目录一定不含模组，扫到直接跳过（省时间，也避开权限报错） */
const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '$recycle.bin',
  'system volume information',
  'windows',
  'program files',
  'program files (x86)',
]);

/** 目录里的这些文件说明「这一层就是模组」：DML 的 .mod，或 DMF 的 info.json */
export function isModFolderNames(names: string[]): boolean {
  return names.some((name) => {
    const lower = name.toLowerCase();
    return lower.endsWith('.mod') || lower === 'info.json';
  });
}

async function readDirEntries(dir: string) {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    // 排序只为让「前 12 个文件」这种界面展示稳定，不排序每次顺序都不一样
    entries.sort((a, b) => a.name.localeCompare(b.name));
    return entries;
  } catch {
    return [];
  }
}

/** 这个目录本身是不是模组目录 */
export async function looksLikeModFolder(dir: string): Promise<boolean> {
  const entries = await readDirEntries(dir);
  return isModFolderNames(entries.map((e) => e.name));
}

export interface ModFolderSearch {
  /** 找到的模组目录（绝对路径），按扫到的顺序 */
  found: string[];
  /** 实际看了多少个目录 */
  scanned: number;
  /** 是否因为看得太多而提前停下 */
  truncated: boolean;
}

/**
 * 在一个目录里找模组目录。
 *
 * 规则：这一层有 .mod / info.json 就认定是模组，不再往下钻；
 * 否则当容器，往子目录里找（最多 CONTAINER_SCAN_DEPTH 层）。
 * 这样「拖一个模组文件夹」「拖 mods 目录」「拖整合包根目录」三种拖法都能用。
 */
export async function findModFolders(root: string, maxDepth = CONTAINER_SCAN_DEPTH): Promise<ModFolderSearch> {
  const found: string[] = [];
  let scanned = 0;
  let truncated = false;

  async function visit(dir: string, depth: number): Promise<void> {
    if (truncated) return;
    if (++scanned > CONTAINER_SCAN_DIRS) {
      truncated = true;
      return;
    }
    const entries = await readDirEntries(dir);
    if (isModFolderNames(entries.map((e) => e.name))) {
      found.push(dir);
      return;
    }
    if (depth >= maxDepth) return;

    for (const entry of entries) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
      if (SKIP_DIRS.has(entry.name.toLowerCase())) continue;
      if (entry.name.startsWith('.forge-tmp-')) continue;
      await visit(join(dir, entry.name), depth + 1);
    }
  }

  await visit(root, 0);
  return { found, scanned, truncated };
}

/** 遍历目录树时的公共状态：计数、上限、提示 */
interface WalkState {
  files: number;
  bytes: number;
  /** 碰到上限就停，并记一条提示 */
  stopped: boolean;
  warnings: string[];
}

type Visitor = (abs: string, rel: string, size: number) => Promise<void>;

async function walk(
  dir: string,
  rel: string,
  depth: number,
  limits: FolderLimits,
  state: WalkState,
  visit: Visitor,
): Promise<void> {
  if (state.stopped) return;
  const entries = await readDirEntries(dir);

  for (const entry of entries) {
    if (state.stopped) return;
    const abs = join(dir, entry.name);
    const childRel = rel ? `${rel}/${entry.name}` : entry.name;

    // 符号链接一律跳过：跟着链接走既可能绕出模组目录，也可能绕成死循环
    if (entry.isSymbolicLink()) {
      state.warnings.push(`跳过符号链接：${childRel}`);
      continue;
    }
    if (entry.isDirectory()) {
      if (depth + 1 > limits.maxDepth) {
        state.warnings.push(`目录超过 ${limits.maxDepth} 层，跳过：${childRel}`);
        continue;
      }
      await walk(abs, childRel, depth + 1, limits, state, visit);
      continue;
    }
    if (!entry.isFile()) continue;

    if (state.files >= limits.maxFiles) {
      state.stopped = true;
      state.warnings.push(`文件数超过 ${limits.maxFiles} 个，已停止`);
      return;
    }
    const info = await stat(abs).catch(() => null);
    if (!info) {
      state.warnings.push(`读不到文件，跳过：${childRel}`);
      continue;
    }
    if (state.bytes + info.size > limits.maxBytes) {
      state.stopped = true;
      state.warnings.push(`体积超过 ${Math.round(limits.maxBytes / 1024 / 1024)} MB，已停止`);
      return;
    }
    state.files++;
    state.bytes += info.size;
    await visit(abs, childRel, info.size);
  }
}

export interface FolderScan {
  fileCount: number;
  totalBytes: number;
  /** 前 12 个相对路径，界面上摊开看结构 */
  sample: string[];
  warnings: string[];
  /** 是否因为撞上限被截断（截断的目录不允许安装） */
  truncated: boolean;
}

/** 安装前体检：只读，不落盘。用来在弹窗里显示「→ mods/X · N 个文件 · 大小」 */
export async function scanFolder(dir: string, limits: FolderLimits = FOLDER_LIMITS): Promise<FolderScan> {
  const state: WalkState = { files: 0, bytes: 0, stopped: false, warnings: [] };
  const sample: string[] = [];
  await walk(dir, '', 0, limits, state, async (_abs, rel) => {
    if (sample.length < 12) sample.push(rel);
  });
  return {
    fileCount: state.files,
    totalBytes: state.bytes,
    sample,
    warnings: state.warnings,
    truncated: state.stopped,
  };
}

/**
 * 把模组目录复制到 destDir（destDir 是刚建好的临时目录）。
 *
 * 走的是「读一个写一个」，不是 fs.cp 一把梭：只有这样才能在中途查文件数 / 体积上限，
 * 并且把「跳过了哪些符号链接」报给用户。
 */
export async function copyFolderTree(
  sourceDir: string,
  destDir: string,
  limits: FolderLimits = FOLDER_LIMITS,
): Promise<{ files: number; bytes: number; warnings: string[] }> {
  const state: WalkState = { files: 0, bytes: 0, stopped: false, warnings: [] };
  await walk(sourceDir, '', 0, limits, state, async (abs, rel, size) => {
    // rel 只来自磁盘上的真实文件名，walk 不会造出 `..`；这里再兜一道，防止拼接逃逸
    if (rel.split('/').includes('..')) throw new Error(`路径不安全：${rel}`);
    const dest = join(destDir, rel);
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(abs, dest);
    void size;
  });

  if (state.stopped) {
    throw new Error(state.warnings[state.warnings.length - 1] ?? '文件夹超过上限');
  }
  return { files: state.files, bytes: state.bytes, warnings: state.warnings };
}