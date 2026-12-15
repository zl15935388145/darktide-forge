/**
 * 扫描 <游戏目录>/mods。
 *
 * 只读，不改任何文件 —— 扫描永远由用户显式触发或启动时执行，
 * 因为 mods 目录可能有几十 GB（含音频类模组），悄悄扫是性能事故。
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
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

/** .mod 是 Lua 表，这里只做浅解析：拿不到就当没有，不猜、不eval */
export function parseModMeta(source: string): ModMeta {
  const pick = (key: string): string | null => {
    const re = new RegExp(`\\b${key}\\s*=\\s*["']([^"']{1,120})["']`);
    const m = source.match(re);
    return m ? m[1].trim() : null;
  };
  return {
    name: pick('name'),
    version: pick('version'),
    author: pick('author'),
    hasModFile: /\bmod\b/.test(source) || source.length > 0,
  };
}

async function findModFile(dir: string, folder: string): Promise<string | null> {
  const candidates = [`${folder}.mod`, `${folder.toLowerCase()}.mod`, `${folder.toUpperCase()}.mod`];
  for (const c of candidates) {
    const p = join(dir, c);
    if (await stat(p).then((s) => s.isFile()).catch(() => false)) return p;
  }
  // 目录名和 .mod 文件名对不上的情况（手动解压很常见），退化成找任意一个 .mod
  const files = await readdir(dir).catch(() => [] as string[]);
  const anyMod = files.find((f) => f.toLowerCase().endsWith('.mod'));
  return anyMod ? join(dir, anyMod) : null;
}

async function measure(dir: string): Promise<{ fileCount: number; bytes: number; truncated: boolean }> {
  let fileCount = 0;
  let bytes = 0;
  let truncated = false;

  async function walk(current: string, depth: number): Promise<void> {
    if (truncated) return;
    const items = await readdir(current, { withFileTypes: true }).catch(() => []);
    for (const item of items) {
      if (truncated) return;
      const full = join(current, item.name);
      if (item.isDirectory()) {
        if (depth >= MAX_DEPTH) continue;
        await walk(full, depth + 1);
      } else if (item.isFile()) {
        const s = await stat(full).catch(() => null);
        if (!s) continue;
        fileCount++;
        bytes += s.size;
        if (fileCount >= MAX_FILES) {
          truncated = true;
          return;
        }
      }
    }
  }

  await walk(dir, 0);
  return { fileCount, bytes, truncated };
}

export async function scanMods(modsDir: string, options: ScanOptions): Promise<InstalledMod[]> {
  const dirents = await readdir(modsDir, { withFileTypes: true }).catch(() => []);
  const result: InstalledMod[] = [];

  for (const dirent of dirents) {
    if (!dirent.isDirectory()) continue;
    if (dirent.name.startsWith('.')) continue;

    const dir = join(modsDir, dirent.name);
    const modFile = await findModFile(dir, dirent.name);
    const source = modFile ? await readFile(modFile, 'utf8').catch(() => '') : '';
    const meta = modFile
      ? parseModMeta(source)
      : { name: null, version: null, author: null, hasModFile: false };
    // .mod 已经读进来了，依赖顺便解析，不额外读盘
    const deps = modFile ? parseModDependencies(source) : { ...EMPTY_DEPENDENCY };
    const info = await readModInfo(dir);
    const size = await measure(dir);

    const order = options.order.get(dirent.name.toLowerCase());
    // info.json 是 DML 正式约定的元数据，比 .mod 里零散声明的字面量更靠谱；
    // 两样都没有时只能用目录名顶，但「用 N 网补全」要靠 nameSource 认出这种情况
    const nameSource: 'info' | 'mod' | 'folder' = info.name ? 'info' : meta.name ? 'mod' : 'folder';
    result.push({
      folder: dirent.name,
      path: dir,
      name: info.name ?? meta.name ?? basename(dirent.name),
      nameSource,
      version: info.version ?? meta.version,
      author: info.author ?? meta.author,
      description: info.description,
      homepage: info.homepage,
      hasModFile: Boolean(modFile),
      fileCount: size.fileCount,
      bytes: size.bytes,
      enabled: order?.enabled ?? false,
      orderIndex: order ? order.index + 1 : null,
      requires: deps.requires,
      loadAfter: deps.loadAfter,
      loadBefore: deps.loadBefore,
    });
  }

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
  const hasDml = await stat(join(root, 'binaries', 'mod_loader')).then(() => true).catch(() => false);
  const hasDmf = await stat(join(modsDir, 'dmf')).then((s) => s.isDirectory()).catch(() => false);
  const hasToggleScript = await stat(join(root, 'toggle_darktide_mods.bat')).then(() => true).catch(() => false);
  const bundleDir = join(root, 'bundle');
  const bundleFiles = await readdir(bundleDir).catch(() => [] as string[]);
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