/**
 * 安装前的压缩包体检 + 落盘计划。
 *
 * 为什么先计划再解压：Nexus 上的包有三种常见形态 ——
 *   a) 顶层就是模组目录（mods/xxx/）
 *   b) 多套了一层（xxx/xxx/），直接解压会变成 mods/xxx/xxx，游戏认不出来
 *   c) 平铺一堆文件在根（脚本型小模组）
 * 不做判断就解压，用户看到的是「装完了但不生效」，排查成本极高。
 * 同时这里负责拦路径穿越（../、绝对路径、盘符），压缩包是不可信输入。
 */
import { unzipSync } from 'fflate';
import { checkEntryLimits } from './archiveLimits.ts';
import { checkRelativePath } from './pathGuard.ts';

export interface ZipFilePlan {
  archivePath: string;
  targetPath: string;
  bytes: number;
}

export interface ZipPlan {
  ok: boolean;
  archiveName: string;
  /** 剥掉公共顶层目录后要写入的相对路径（相对 mods/） */
  files: ZipFilePlan[];
  /** 被剥掉的冗余层，null 表示没有 */
  wrapper: string | null;
  /** 最终落点：mods/<modRoot> */
  modRoot: string;
  hasModFile: boolean;
  totalBytes: number;
  unsafe: string[];
  warnings: string[];
}

function normalize(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\.\//, '');
}

export function isUnsafePath(p: string): boolean {
  const n = normalize(p);
  if (n === '' || n.includes('\0')) return true;
  if (n.startsWith('/')) return true;
  if (/^[a-zA-Z]:/.test(n)) return true;
  return n.split('/').some((seg) => seg === '..');
}

export function normalizeArchivePath(p: string): string {
  return normalize(p);
}

export function planInstall(buffer: Uint8Array, archiveName: string): ZipPlan {
  let raw: Record<string, Uint8Array>;
  try {
    raw = unzipSync(buffer);
  } catch (err) {
    return {
      ok: false,
      archiveName,
      files: [],
      wrapper: null,
      modRoot: '',
      hasModFile: false,
      totalBytes: 0,
      unsafe: [],
      warnings: [`无法解压：${(err as Error).message}。可能不是 zip，或文件下载不完整`],
    };
  }
  return planFromEntries(raw, archiveName);
}

/**
 * 已经解出条目之后再做体检。
 *
 * 7z / rar 走系统 7-Zip 解到临时目录再读回来（见 main/sevenZip.ts），
 * 拿到的形状和 fflate 的 `unzipSync` 一致，所以体检规则只写这一份。
 */
export function planFromEntries(raw: Record<string, Uint8Array>, archiveName: string): ZipPlan {
  const unsafe: string[] = [];
  const files: { path: string; bytes: number }[] = [];
  /** 小写路径表：Windows 不区分大小写，`Mod/x` 和 `mod/y` 会落进同一个目录 */
  const lowered = new Map<string, string>();
  /** 既当文件又当目录的路径，解压必定失败 */
  const asFile = new Set<string>();
  const asDir = new Set<string>();

  for (const [name, data] of Object.entries(raw)) {
    if (name.endsWith('/')) continue; // 目录条目，落盘时按需创建
    if (isUnsafePath(name)) {
      unsafe.push(name);
      continue;
    }
    // 除了 `..` / 盘符，再按 Windows 的实际规则过一遍：保留设备名、尾随点空格、非法字符、超长
    const check = checkRelativePath(name);
    if (!check.ok) {
      unsafe.push(`${name}（${check.reason ?? '路径不合法'}）`);
      continue;
    }

    const key = normalize(name).toLowerCase();
    const seen = lowered.get(key);
    if (seen && seen !== normalize(name)) {
      // 同一条路径出现两种大小写：在 Windows 上会互相覆盖，真实文件名不可预测
      unsafe.push(`${name}（与 ${seen} 仅大小写不同）`);
      continue;
    }
    lowered.set(key, normalize(name));

    const parts = normalize(name).split('/');
    asFile.add(key);
    for (let i = 1; i < parts.length; i++) asDir.add(parts.slice(0, i).join('/').toLowerCase());

    files.push({ path: normalize(name), bytes: data.length });
  }

  // 文件与目录同名（如根上有 `data` 文件和 `data/x.txt`），任何平台都落不了盘
  for (const key of asFile) {
    if (asDir.has(key)) {
      unsafe.push(`${lowered.get(key) ?? key}（同名路径既是文件又是目录）`);
    }
  }

  // 资源限额：条目数、单文件、总量、深度、路径长度
  const limits = checkEntryLimits(files);
  if (!limits.ok && limits.reason) unsafe.push(limits.reason);

  if (files.length === 0 && unsafe.length === 0) {
    return {
      ok: false, archiveName, files: [], wrapper: null, modRoot: '',
      hasModFile: false, totalBytes: 0, unsafe,
      warnings: ['压缩包是空的'],
    };
  }

  // 所有条目是否共用一个顶层目录
  const tops = new Set(files.map((f) => f.path.split('/')[0]));
  const sharedTop = tops.size === 1 ? [...tops][0] : null;

  // 多套一层的判定：剥掉唯一顶层后，里面仍然只剩一个目录，且 .mod 在那个目录里。
  // 例如 Foo/Foo/Foo.mod 要剥，Foo/Foo.mod + Foo/scripts 不能剥。
  // 另外剥完之后必须还剩一层目录：像 FancyHud/FancyHud.mod 这种标准结构，
  // 剥掉 FancyHud 就会把 .mod 文件本身当成模组目录，装出 mods/FancyHud.mod/... 来。
  let wrapper: string | null = null;
  if (sharedTop && files.every((f) => f.path.includes('/'))) {
    const rest = files.map((f) => f.path.slice(sharedTop.length + 1));
    const stillHasDirLevel = rest.every((p) => p.includes('/'));
    const innerTops = new Set(rest.map((p) => p.split('/')[0]));
    const innerHasMod = rest.some((p) => p.toLowerCase().endsWith('.mod'));
    if (stillHasDirLevel && innerTops.size === 1 && innerHasMod) wrapper = sharedTop;
  }

  const stripped = files.map((f) => ({
    archivePath: normalize(f.path),
    targetPath: wrapper ? f.path.slice(wrapper.length + 1) : f.path,
    bytes: f.bytes,
  }));

  const innerTops = new Set(stripped.map((f) => f.targetPath.split('/')[0]));
  const innerShared = innerTops.size === 1 ? [...innerTops][0] : null;
  const modRoot = innerShared ?? archiveName.replace(/\.(zip|7z|rar)$/i, '').replace(/[^\w.\- ]/g, '_');

  const hasModFile = stripped.some((f) => f.targetPath.toLowerCase().endsWith('.mod'));
  const warnings: string[] = [];
  if (unsafe.length > 0) {
    // 列出前三条就够定位问题了；太多全塞进 toast 反而看不清
    const sample = unsafe.slice(0, 3).join('、');
    const more = unsafe.length > 3 ? ` 等 ${unsafe.length} 条` : '';
    warnings.push(`包含 ${unsafe.length} 个不安全的路径条目，已阻止安装：${sample}${more}`);
  }
  if (!hasModFile) warnings.push('包内没有 .mod 文件，可能不是暗潮模组，或需要手动确认目录结构');
  if (innerTops.size > 1) warnings.push('包内顶层有多个文件夹或文件，安装后会落在同一个目录下，请确认结构');

  return {
    ok: unsafe.length === 0,
    archiveName,
    files: stripped,
    wrapper,
    modRoot,
    hasModFile,
    totalBytes: stripped.reduce((n, f) => n + f.bytes, 0),
    unsafe,
    warnings,
  };
}

/** 真正落盘：目标路径必须在 mods 目录内，最后再校验一次，防止计划阶段被绕过 */
export function assertInside(baseDir: string, target: string): void {
  const base = baseDir.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const t = target.replace(/\\/g, '/').toLowerCase();
  if (!t.startsWith(base + '/')) {
    throw new Error(`拒绝写入 mods 目录之外的路径：${target}`);
  }
}