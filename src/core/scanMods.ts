/**
 * 扫描 <游戏目录>/mods。
 *
 * 只读，不改任何文件 —— 扫描永远由用户显式触发或启动时执行，
 * 因为 mods 目录可能有几十 GB（含音频类模组），悄悄扫是性能事故。
 */
import type { Dirent } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { basename, join, resolve, sep } from 'node:path';
import type { InstalledMod } from './types.ts';
import { EMPTY_DEPENDENCY, parseModDependencies } from './deps.ts';
import { isSafeModFolderName } from './pathGuard.ts';

/** 单个模组统计的熔断阈值：超过就停止累加，只标注「较大」而不是把 UI 卡死 */
const MAX_FILES = 4000;
const MAX_DEPTH = 6;

export interface ScanOptions {
  /** 目录名 -> 顺序文件里的启用状态与位次 */
  order: Map<string, { enabled: boolean; index: number }>;
}

interface ModMeta {
  name: string | null;
  version: string | null;
  author: string | null;
  hasModFile: boolean;
}

/** info.json 里我们关心的字段，拿不到的填 null */
export interface ModInfo {
  name: string | null;
  description: string | null;
  version: string | null;
  author: string | null;
  homepage: string | null;
}

/** info.json 正常只有几百字节；超过这个数说明不是我们想读的那种文件 */
const INFO_MAX_BYTES = 64 * 1024;

const EMPTY_INFO: ModInfo = { name: null, description: null, version: null, author: null, homepage: null };

function textOf(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  // 简介里常有换行和连续空格，压成一行，详情面板按段落展示
  const text = value.replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, max) : null;
}

/** 只放行 http/https：info.json 是 mod 作者写的，不能让它唤起任意协议 */
export function homepageOf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** 逐字段校验：类型不对就当没写，别把 object/数组塞进界面 */
export function parseModInfo(raw: unknown): ModInfo {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...EMPTY_INFO };
  const obj = raw as Record<string, unknown>;
  return {
    name: textOf(obj.name, 120),
    description: textOf(obj.description, 2000),
    version: textOf(obj.version, 40),
    author: textOf(obj.author, 120),
    homepage: homepageOf(obj.homepage),
  };
}

/**
 * mods 下的目录名是否可以直接拼路径用。
 * 允许多字节（中文、日文目录名很常见），只挡真正的危险字符：
 * 路径分隔符、Windows 非法字符、控制字符，以及 . / .. 这两种跳出去的写法。
 */
export function isSafeFolderName(name: string): boolean {
  // 统一走 pathGuard：保留设备名、尾随点空格、长度这些规则只维护一份
  return isSafeModFolderName(name).ok;
}

/** 读 <mod 目录>/info.json；文件不存在、读不动、JSON 坏了都返回空值，不挡扫描 */
export async function readModInfo(dir: string): Promise<ModInfo> {
  const file = join(dir, 'info.json');
  const info = await stat(file).catch(() => null);
  if (!info || !info.isFile() || info.size === 0 || info.size > INFO_MAX_BYTES) return { ...EMPTY_INFO };
  const text = await readFile(file, 'utf8').catch(() => '');
  if (!text) return { ...EMPTY_INFO };
  try {
    return parseModInfo(JSON.parse(text) as unknown);
  } catch {
    return { ...EMPTY_INFO };
  }
}

const META_NAME_RE = /\bname\s*=\s*["']([^"']{1,120})["']/;
const META_VERSION_RE = /\bversion\s*=\s*["']([^"']{1,120})["']/;
const META_AUTHOR_RE = /\bauthor\s*=\s*["']([^"']{1,120})["']/;

/** .mod 是 Lua 表，这里只做浅解析：拿不到就当没有，不猜、不eval */
export function parseModMeta(source: string): ModMeta {
  const name = source.match(META_NAME_RE)?.[1]?.trim() ?? null;
  const version = source.match(META_VERSION_RE)?.[1]?.trim() ?? null;
  const author = source.match(META_AUTHOR_RE)?.[1]?.trim() ?? null;
  return {
    name,
    version,
    author,
    hasModFile: /\bmod\b/.test(source) || source.length > 0,
  };
}

/** 有上限的并发：mods 目录几百个时也不会一次把文件句柄打满 */
async function mapLimit<T, R>(items: readonly T[], limit: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const run = async (): Promise<void> => {
    for (;;) {
      const index = next++;
      if (index >= items.length) return;
      out[index] = await worker(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return out;
}

/**
 * 从已读到的目录项里单次遍历找出 `.mod` 文件，不再构造 Map 或反复 stat。
 * 优先级：精确同名 > 小写/大写同名 > win32 忽略大小写同名 > 任意 .mod 兜底。
 */
function findModEntry(entries: readonly Dirent[], folder: string): Dirent | null {
  const exactName = `${folder}.mod`;
  const lowerFolder = folder.toLowerCase();
  const lowerName = `${lowerFolder}.mod`;
  const upperName = `${folder.toUpperCase()}.mod`;
  const isWin = process.platform === 'win32';
  let lowerHit: Dirent | null = null;
  let upperHit: Dirent | null = null;
  let ciHit: Dirent | null = null;
  let anyMod: Dirent | null = null;

  for (const entry of entries) {
    if (entry.isDirectory()) continue;
    const name = entry.name;
    if (name === exactName) return entry;
    if (!lowerHit && name === lowerName) lowerHit = entry;
    else if (!upperHit && name === upperName) upperHit = entry;
    const nameLower = name.toLowerCase();
    if (isWin && !ciHit && nameLower === lowerName) ciHit = entry;
    if (!anyMod && nameLower.endsWith('.mod')) anyMod = entry;
  }
  return lowerHit ?? upperHit ?? ciHit ?? anyMod;
}

function findInfoEntry(entries: readonly Dirent[]): Dirent | null {
  for (const entry of entries) {
    if (entry.name === 'info.json' && !entry.isDirectory()) return entry;
  }
  if (process.platform === 'win32') {
    return entries.find((e) => !e.isDirectory() && e.name.toLowerCase() === 'info.json') ?? null;
  }
  return null;
}

function parseModInfoText(text: string): ModInfo {
  if (!text) return { ...EMPTY_INFO };
  try {
    return parseModInfo(JSON.parse(text) as unknown);
  } catch {
    return { ...EMPTY_INFO };
  }
}

async function measureFromEntries(
  dir: string,
  rootEntries: readonly Dirent[],
): Promise<{ fileCount: number; bytes: number; truncated: boolean }> {
  let fileCount = 0;
  let bytes = 0;
  let truncated = false;

  /** 同一层文件的 stat 并发发出去；目录仍按顺序递归，命中上限就立刻停 */
  async function walk(current: string, depth: number, items: readonly Dirent[]): Promise<void> {
    if (truncated) return;
    const subdirs: Dirent[] = [];
    const files: Dirent[] = [];
    for (const item of items) {
      if (item.isDirectory()) {
        if (depth < MAX_DEPTH) subdirs.push(item);
      } else if (item.isFile()) {
        files.push(item);
      }
    }
    if (files.length > 0) {
      const remaining = Math.max(0, MAX_FILES - fileCount);
      const batch = files.slice(0, remaining);
      const sizes = await Promise.all(
        batch.map((item) => stat(join(current, item.name)).then((s) => s.size).catch(() => null)),
      );
      for (const size of sizes) {
        if (size === null) continue;
        fileCount++;
        bytes += size;
        if (fileCount >= MAX_FILES) {
          truncated = true;
          return;
        }
      }
      if (files.length > batch.length) {
        truncated = true;
        return;
      }
    }
    for (const sub of subdirs) {
      if (truncated) return;
      const child = join(current, sub.name);
      const childItems = await readdir(child, { withFileTypes: true }).catch(() => [] as Dirent[]);
      await walk(child, depth + 1, childItems);
    }
  }

  await walk(dir, 0, rootEntries);
  return { fileCount, bytes, truncated };
}

interface CachedModScan {
  dirMtimeMs: number;
  modMtimeMs: number;
  infoMtimeMs: number;
  modName: string | null;
  infoName: string | null;
  modSize: number;
  infoSize: number;
  mod: Omit<InstalledMod, 'enabled' | 'orderIndex'>;
}

/** 按「目录路径」缓存未变化的模组扫描结果，避免反复 stat 数千个文件 */
const modScanCache = new Map<string, CachedModScan>();
/** 每次 invalidate 递增；扫描开始后若发生失效，就不再回填这份旧快照 */
let scanCacheEpoch = 0;

/** Windows 路径大小写不敏感，统一归一化，避免同一目录缓存两份或失效不掉 */
function cacheDirKey(dir: string): string {
  const abs = resolve(dir);
  return process.platform === 'win32' ? abs.toLowerCase() : abs;
}

/**
 * 失效扫描缓存。应用自己安装/卸载/覆盖模组后要调用，
 * 不能只依赖 mtime —— 覆盖安装或修改子目录里的脚本不一定会改顶层目录 / .mod 的 mtime。
 */
export function invalidateScanCache(targetDir?: string): void {
  scanCacheEpoch += 1;
  if (!targetDir) {
    modScanCache.clear();
    return;
  }
  const target = cacheDirKey(targetDir);
  const prefix = target.endsWith(sep) ? target : `${target}${sep}`;
  for (const key of modScanCache.keys()) {
    if (key === target || key.startsWith(prefix)) modScanCache.delete(key);
  }
}

async function scanOneMod(modsDir: string, folder: string, options: ScanOptions): Promise<InstalledMod> {
  const dir = join(modsDir, folder);
  const cacheKey = cacheDirKey(dir);
  const startedEpoch = scanCacheEpoch;
  const [dirStat, entries] = await Promise.all([
    stat(dir).catch(() => null),
    readdir(dir, { withFileTypes: true }).catch(() => [] as Dirent[]),
  ]);
  const modEntry = findModEntry(entries, folder);
  const modFile = modEntry ? join(dir, modEntry.name) : null;
  const infoEntry = findInfoEntry(entries);
  const infoFile = infoEntry ? join(dir, infoEntry.name) : null;

  const [modStat, infoStat] = await Promise.all([
    modFile ? stat(modFile).catch(() => null) : Promise.resolve(null),
    infoFile ? stat(infoFile).catch(() => null) : Promise.resolve(null),
  ]);

  const dirMtimeMs = dirStat?.mtimeMs ?? 0;
  const modMtimeMs = modStat?.mtimeMs ?? 0;
  const infoMtimeMs = infoStat?.mtimeMs ?? 0;
  const modName = modEntry?.name ?? null;
  const infoName = infoEntry?.name ?? null;
  const modSize = modStat?.size ?? -1;
  const infoSize = infoStat?.size ?? -1;
  const cached = modScanCache.get(cacheKey);
  const order = options.order.get(folder.toLowerCase());

  if (
    cached &&
    dirMtimeMs > 0 &&
    cached.dirMtimeMs === dirMtimeMs &&
    cached.modMtimeMs === modMtimeMs &&
    cached.infoMtimeMs === infoMtimeMs &&
    cached.modName === modName &&
    cached.infoName === infoName &&
    cached.modSize === modSize &&
    cached.infoSize === infoSize
  ) {
    return {
      ...cached.mod,
      folder,
      path: dir,
      enabled: order?.enabled ?? false,
      orderIndex: order ? order.index + 1 : null,
    };
  }

  const source = modFile ? await readFile(modFile, 'utf8').catch(() => '') : '';
  const meta = modFile
    ? parseModMeta(source)
    : { name: null, version: null, author: null, hasModFile: false };
  // .mod 已经读进来了，依赖顺便解析，不额外读盘
  const deps = modFile ? parseModDependencies(source) : { ...EMPTY_DEPENDENCY };
  const info =
    infoFile && infoStat && infoStat.isFile() && infoStat.size > 0 && infoStat.size <= INFO_MAX_BYTES
      ? parseModInfoText(await readFile(infoFile, 'utf8').catch(() => ''))
      : { ...EMPTY_INFO };
  const size = await measureFromEntries(dir, entries);

  // info.json 是 DML 正式约定的元数据，比 .mod 里零散声明的字面量更靠谱；
  // 两样都没有时只能用目录名顶，但「用 N 网补全」要靠 nameSource 认出这种情况
  const nameSource: 'info' | 'mod' | 'folder' = info.name ? 'info' : meta.name ? 'mod' : 'folder';
  const baseMod: Omit<InstalledMod, 'enabled' | 'orderIndex'> = {
    folder,
    path: dir,
    name: info.name ?? meta.name ?? basename(folder),
    nameSource,
    version: info.version ?? meta.version,
    author: info.author ?? meta.author,
    description: info.description,
    homepage: info.homepage,
    hasModFile: Boolean(modFile),
    fileCount: size.fileCount,
    bytes: size.bytes,
    requires: deps.requires,
    loadAfter: deps.loadAfter,
    loadBefore: deps.loadBefore,
  };
  if (dirMtimeMs > 0 && scanCacheEpoch === startedEpoch) {
    modScanCache.set(cacheKey, {
      dirMtimeMs,
      modMtimeMs,
      infoMtimeMs,
      modName,
      infoName,
      modSize,
      infoSize,
      mod: baseMod,
    });
  }
  return {
    ...baseMod,
    enabled: order?.enabled ?? false,
    orderIndex: order ? order.index + 1 : null,
  };
}

/** 同时扫多少个模组目录：够掩盖 4 线程 libuv 的 I/O 等待，又不会把磁盘打满 */
const SCAN_CONCURRENCY = 16;

export async function scanMods(modsDir: string, options: ScanOptions): Promise<InstalledMod[]> {
  const dirents = await readdir(modsDir, { withFileTypes: true }).catch(() => [] as Dirent[]);
  const folders = dirents
    .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
    .map((d) => d.name);
  const activeDirs = new Set(folders.map((folder) => cacheDirKey(join(modsDir, folder))));
  const rootKey = cacheDirKey(modsDir);
  const rootPrefix = rootKey.endsWith(sep) ? rootKey : `${rootKey}${sep}`;
  // 清理已删除目录的缓存项，防止长期运行内存增长
  for (const key of modScanCache.keys()) {
    if (!activeDirs.has(key) && key.startsWith(rootPrefix)) modScanCache.delete(key);
  }
  const result = await mapLimit(folders, SCAN_CONCURRENCY, (folder) => scanOneMod(modsDir, folder, options));

  // 已登记的按顺序排，未登记的按名字排在后面 —— 用户扫一眼就能发现漏登记的
  return result.sort((a, b) => {
    const ai = a.orderIndex ?? Number.MAX_SAFE_INTEGER;
    const bi = b.orderIndex ?? Number.MAX_SAFE_INTEGER;
    if (ai !== bi) return ai - bi;
    return a.name.localeCompare(b.name, 'zh-CN');
  });
}

/** 游戏目录合法性判断：这四样齐了才算装过 DML，否则界面要引导去装，而不是报一堆扫描失败 */
export interface GameProbe {
  ok: boolean;
  modsDir: string;
  hasDml: boolean;
  hasDmf: boolean;
  hasToggleScript: boolean;
  /**
   * 当前是否已打补丁（游戏启动时会加载 mods）。
   *
   * 判据是 `bundle/bundle_database.data.bak` 在不在：dtkit-patch 打补丁前会把原始数据库
   * 备份成 .bak，撤补丁时还原并删掉它。曾经用「bundle 里有没有 *.patch_ 文件」当判据，
   * 但那是 DML 自带的补丁素材，装过 DML 就一直在，撤了补丁它也不走 —— 结果「已打补丁」
   * 永远为真，开关和诊断都被骗了。
   */
  hasBundlePatch: boolean;
  /** DML 自带的补丁素材（*.patch_999）在不在：不在就没法打补丁 */
  hasPatchFile: boolean;
  missing: string[];
}

export async function probeGame(root: string): Promise<GameProbe> {
  const modsDir = join(root, 'mods');
  const bundleDir = join(root, 'bundle');
  // 四项探测互不依赖：并发发出去，别一次次等磁盘往返
  const [hasDml, hasDmf, hasToggleScript, bundleFiles] = await Promise.all([
    stat(join(root, 'binaries', 'mod_loader')).then(() => true).catch(() => false),
    stat(join(modsDir, 'dmf')).then((s) => s.isDirectory()).catch(() => false),
    stat(join(root, 'toggle_darktide_mods.bat')).then(() => true).catch(() => false),
    readdir(bundleDir).catch(() => [] as string[]),
  ]);
  const lower = bundleFiles.map((f) => f.toLowerCase());
  const hasBundlePatch = lower.includes('bundle_database.data.bak');
  const hasPatchFile = lower.some((f) => f.includes('.patch_'));

  const missing: string[] = [];
  if (!hasDml) missing.push('binaries/mod_loader（Darktide Mod Loader 未安装或未解压到游戏根目录）');
  if (!hasDmf) missing.push('mods/dmf（Darktide Mod Framework 未安装）');
  if (!hasToggleScript) missing.push('toggle_darktide_mods.bat（无法给游戏打补丁）');
  if (!hasPatchFile) missing.push('bundle/*.patch_XXX（缺少补丁素材，装 DML 时被漏掉了）');
  // 「当前没打补丁」不算缺东西：DML 装全了、只是总开关关着，属于正常使用状态。
  // 它由 hasBundlePatch 单独表达（工具栏徽标 + 右上角开关），不参与 ok 的判断。

  return { ok: missing.length === 0, modsDir, hasDml, hasDmf, hasToggleScript, hasBundlePatch, hasPatchFile, missing };
}