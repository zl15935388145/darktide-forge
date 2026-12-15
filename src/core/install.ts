/**
 * 安装 / 卸载的实际落盘动作。
 *
 * 三条硬规矩（踩过的坑都在这里）：
 * 1. 先解到 mods/.forge-tmp-*，全部写完再整体 rename 成目标目录。
 *    中途失败只留一个临时目录，不会出现「装了一半、游戏报错、用户不知道删哪个」。
 * 2. 覆盖安装不直接删旧目录，先移进回收站（userData/trash），装错了还能捞回来。
 * 3. 目标路径每次落盘前都重新 assertInside，不信任前面算出来的字符串。
 */
import { cp, mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { unzipSync } from 'fflate';
import { assertInside, planFromEntries, type ZipPlan } from './zipPlan.ts';
import { isInsideDir, isSafeModFolderName } from './pathGuard.ts';
import { readEntriesVia7z, type ArchiveKind } from './sevenZip.ts';
import { copyFolderTree, looksLikeModFolder, scanFolder } from './folderMod.ts';

export type { ArchiveKind };
import { appendMod, readTextFile, setEnabled, writeFileAtomic } from './loadOrder.ts';
import { isReservedFolder } from './reserved.ts';

/** 渲染层传进来的目录名是不可信输入，这些形状一律拒绝 */
export function isSafeFolderName(name: string): boolean {
  return isSafeModFolderName(name).ok;
}

async function pathExists(p: string): Promise<boolean> {
  return stat(p).then(() => true).catch(() => false);
}

/** 回收站目录名用「年月日-时分秒」，比 ISO 好读，也避开 Windows 不允许的冒号 */
export function trashStamp(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`;
}

/** 把整个目录挪进回收站，返回落点路径。跨盘 rename 会失败，退化成复制后删除 */
export async function moveToTrash(sourceDir: string, trashDir: string, label = basename(sourceDir)): Promise<string> {
  await mkdir(trashDir, { recursive: true });
  const base = `${label}-${trashStamp()}`;
  let dest = join(trashDir, base);
  for (let i = 2; await pathExists(dest); i++) dest = join(trashDir, `${base}-${i}`);

  try {
    await rename(sourceDir, dest);
  } catch {
    await cp(sourceDir, dest, { recursive: true });
    await rm(sourceDir, { recursive: true, force: true });
  }
  return dest;
}

export interface InstallOptions {
  modsDir: string;
  trashDir: string;
  /** 同名目录已存在时是否覆盖（旧目录先移进回收站） */
  replace?: boolean;
}

/** 记在模组目录里的来源信息，用来判断「这个文件我装过没有」 */
export interface ModSource {
  modId: number;
  fileId: number | null;
  version: string | null;
  installedAt: number;
}

export const SOURCE_FILE = '.forge-source.json';

export async function writeSourceMeta(targetDir: string, source: ModSource): Promise<void> {
  await writeFile(join(targetDir, SOURCE_FILE), JSON.stringify(source, null, 2), 'utf8');
}

export async function readSourceMeta(targetDir: string): Promise<ModSource | null> {
  try {
    const raw = await readFile(join(targetDir, SOURCE_FILE), 'utf8');
    const parsed = JSON.parse(raw) as Partial<ModSource>;
    if (typeof parsed.modId !== 'number') return null;
    return {
      modId: parsed.modId,
      fileId: typeof parsed.fileId === 'number' ? parsed.fileId : null,
      version: typeof parsed.version === 'string' ? parsed.version : null,
      installedAt: typeof parsed.installedAt === 'number' ? parsed.installedAt : 0,
    };
  } catch {
    return null;
  }
}

export interface InstallOutcome {
  ok: boolean;
  modRoot: string;
  targetDir: string;
  written: number;
  bytes: number;
  /** 被覆盖的旧目录（已移入回收站）；null 表示没有覆盖 */
  backupPath: string | null;
  error?: string;
}

export async function installArchive(buffer: Uint8Array, plan: ZipPlan, opts: InstallOptions): Promise<InstallOutcome> {
  const fail = (error: string): InstallOutcome => ({
    ok: false, modRoot: plan.modRoot, targetDir: '', written: 0, bytes: 0, backupPath: null, error,
  });

  if (!plan.ok) return fail(plan.warnings[0] ?? '压缩包体检未通过');

  let archive: Record<string, Uint8Array>;
  try {
    archive = unzipSync(buffer);
  } catch (err) {
    return fail(`解压失败：${(err as Error).message}`);
  }
  return installEntries(archive, plan, opts);
}

/**
 * 临时目录 → 正式目录的收尾。压缩包和文件夹两条路共用这一份：
 * 旧目录先进回收站，再 rename 过去；rename 失败（杀软占用等）退化成复制。
 * 真失败时尽量把旧版本放回去，别让用户「新版没装上、旧版也没了」。
 */
async function commitTmpDir(
  tmpDir: string,
  modRoot: string,
  existedBefore: boolean,
  opts: InstallOptions,
): Promise<
  { ok: true; targetDir: string; backupPath: string | null } | { ok: false; targetDir: string; backupPath: string | null; error: string }
> {
  const targetDir = join(opts.modsDir, modRoot);
  let backupPath: string | null = null;

  if (existedBefore) backupPath = await moveToTrash(targetDir, opts.trashDir, modRoot);

  try {
    await rename(tmpDir, targetDir);
    return { ok: true, targetDir, backupPath };
  } catch {
    // 落到这里再试复制：少数情况下目标目录被占用，rename 会失败
    try {
      await cp(tmpDir, targetDir, { recursive: true });
      await rm(tmpDir, { recursive: true, force: true });
      return { ok: true, targetDir, backupPath };
    } catch (err) {
      await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
      await rm(targetDir, { recursive: true, force: true }).catch(() => {});
      if (backupPath) {
        try {
          await cp(backupPath, targetDir, { recursive: true });
        } catch {
          // 放不回去也不丢数据：backupPath 仍在回收站，界面里能手动恢复
          return { ok: false, targetDir, backupPath, error: `安装失败且旧版本未能自动恢复，请到回收站恢复：${backupPath}` };
        }
        return { ok: false, targetDir, backupPath, error: `安装失败，旧版本已恢复：${(err as Error).message}` };
      }
      return { ok: false, targetDir, backupPath, error: (err as Error).message };
    }
  }
}

/**
 * 已经解出条目之后的落盘。zip 由 fflate 解，7z/rar 由系统 7-Zip 解，
 * 两条路最后都汇到这里 —— 目录结构判定、临时目录、回收站、rename 只有一份实现。
 */
export async function installEntries(entries: Record<string, Uint8Array>, plan: ZipPlan, opts: InstallOptions): Promise<InstallOutcome> {
  const fail = (error: string): InstallOutcome => ({
    ok: false, modRoot: plan.modRoot, targetDir: '', written: 0, bytes: 0, backupPath: null, error,
  });

  if (!plan.ok) return fail(plan.warnings[0] ?? '压缩包体检未通过');
  if (!isSafeFolderName(plan.modRoot)) return fail(`落点目录名不合法：${plan.modRoot}`);
  if (plan.files.length === 0) return fail('压缩包里没有可安装的文件');

  const targetDir = join(opts.modsDir, plan.modRoot);
  assertInside(opts.modsDir, targetDir);

  const existedBefore = await pathExists(targetDir);
  if (existedBefore && !opts.replace) return fail(`mods/${plan.modRoot} 已存在，未覆盖`);

  const tmpDir = join(opts.modsDir, `.forge-tmp-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`);
  await mkdir(tmpDir, { recursive: true });

  let written = 0;
  let bytes = 0;

  try {
    for (const file of plan.files) {
      const data = entries[file.archivePath];
      if (!data) continue;
      // targetPath 通常已经以 modRoot 开头（剥掉冗余层后的相对路径），否则补上一层
      const rel = file.targetPath.startsWith(`${plan.modRoot}/`)
        ? file.targetPath.slice(plan.modRoot.length + 1)
        : file.targetPath;
      const dest = join(tmpDir, rel);
      assertInside(tmpDir, dest);
      await mkdir(dirname(dest), { recursive: true });
      await writeFile(dest, data);
      written++;
      bytes += data.length;
    }

    if (written === 0) throw new Error('没有写入任何文件');
  } catch (err) {
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    // 这次是新增（不是覆盖）时，半成品目标目录也要清掉，避免留下不能用的模组
    if (!existedBefore) await rm(targetDir, { recursive: true, force: true }).catch(() => {});
    return { ...fail((err as Error).message), targetDir };
  }

  const commit = await commitTmpDir(tmpDir, plan.modRoot, existedBefore, opts);
  if (!commit.ok) return { ...fail(commit.error), targetDir: commit.targetDir, backupPath: commit.backupPath };
  return { ok: true, modRoot: plan.modRoot, targetDir: commit.targetDir, written, bytes, backupPath: commit.backupPath };
}

/**
 * 装一个「文件夹形态」的模组：把整个目录树复制进 mods/<文件夹名>。
 *
 * 和压缩包走同一套收尾（临时目录 → 旧目录进回收站 → rename），所以覆盖安装、
 * 失败回滚、来源记录这些行为完全一致，只有「内容从哪来」不同。
 */
export async function installFolder(sourceDir: string, opts: InstallOptions): Promise<InstallOutcome> {
  const modRoot = basename(sourceDir);
  const fail = (error: string): InstallOutcome => ({
    ok: false, modRoot, targetDir: '', written: 0, bytes: 0, backupPath: null, error,
  });

  const info = await stat(sourceDir).catch(() => null);
  if (!info?.isDirectory()) return fail('文件夹不存在');
  if (!isSafeFolderName(modRoot)) return fail(`文件夹名不能直接当模组目录：${modRoot}`);

  const targetDir = join(opts.modsDir, modRoot);
  assertInside(opts.modsDir, targetDir);

  // 拖进来的就是已装好的那个目录（比如从 mods 里拖出来又拖回去）：复制自己没意义
  if (isInsideDir(opts.modsDir, sourceDir)) return fail('这个文件夹已经在 mods 目录里了，不用再装一遍');
  // 没有 .mod / info.json 的目录装进去也不会被加载，先拦住，别让用户以为装成功了
  if (!(await looksLikeModFolder(sourceDir))) return fail('文件夹里没有 .mod 或 info.json，不像暗潮模组');

  const existedBefore = await pathExists(targetDir);
  if (existedBefore && !opts.replace) return fail(`mods/${modRoot} 已存在，未覆盖`);

  const tmpDir = join(opts.modsDir, `.forge-tmp-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`);
  await mkdir(tmpDir, { recursive: true });

  let copied: { files: number; bytes: number; warnings: string[] };
  try {
    copied = await copyFolderTree(sourceDir, tmpDir);
    if (copied.files === 0) throw new Error('文件夹里没有文件');
  } catch (err) {
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    return { ...fail((err as Error).message), targetDir };
  }

  const commit = await commitTmpDir(tmpDir, modRoot, existedBefore, opts);
  if (!commit.ok) return { ...fail(commit.error), targetDir: commit.targetDir, backupPath: commit.backupPath };
  return { ok: true, modRoot, targetDir: commit.targetDir, written: copied.files, bytes: copied.bytes, backupPath: commit.backupPath };
}

/** 目录体检：给「安装前检查」弹窗用，只读 */
export async function previewFolder(sourceDir: string): Promise<{ modRoot: string; fileCount: number; totalBytes: number; sample: string[]; warnings: string[]; truncated: boolean; hasModFile: boolean }> {
  const scan = await scanFolder(sourceDir);
  return {
    modRoot: basename(sourceDir),
    fileCount: scan.fileCount,
    totalBytes: scan.totalBytes,
    sample: scan.sample,
    warnings: scan.warnings,
    truncated: scan.truncated,
    hasModFile: await looksLikeModFolder(sourceDir),
  };
}

export interface UninstallOutcome {
  ok: boolean;
  trashPath?: string;
  error?: string;
}

/** 卸载 = 移进回收站，不物理删除。dmf 是模组框架，卸掉会让所有模组失效，直接拦住 */
export async function uninstallMod(modsDir: string, trashDir: string, folder: string): Promise<UninstallOutcome> {
  if (!isSafeFolderName(folder)) return { ok: false, error: `目录名不合法：${folder}` };
  if (folder.toLowerCase() === 'dmf') {
    return { ok: false, error: 'dmf 是暗潮模组框架（Darktide Mod Framework），卸掉它所有模组都会失效；确实要删请手动处理' };
  }

  const target = join(modsDir, folder);
  assertInside(modsDir, target);

  const isDir = await stat(target).then((s) => s.isDirectory()).catch(() => false);
  if (!isDir) return { ok: false, error: `mods/${folder} 不存在` };

  const trashPath = await moveToTrash(target, trashDir, folder);
  return { ok: true, trashPath };
}

/** 读压缩包；超过上限直接拒绝，避免把几十 GB 的包读进内存把进程搞挂 */
export const MAX_ARCHIVE_BYTES = 512 * 1024 * 1024;

export type ArchiveEntries = Record<string, Uint8Array>;

/** 拖进来的包按扩展名分流：zip 走 fflate，7z/rar 走系统 7-Zip */
/** 按扩展名判格式。tar / tar.gz / tgz / gz 都走 7za，和 7z 同一条路 */
export function archiveKindOf(path: string): ArchiveKind | null {
  if (/\.zip$/i.test(path)) return 'zip';
  if (/\.7z$/i.test(path)) return '7z';
  if (/\.rar$/i.test(path)) return 'rar';
  if (/\.(tar|tar\.gz|tgz|gz)$/i.test(path)) return 'tar';
  return null;
}

export async function readArchive(
  archivePath: string,
): Promise<{ ok: true; entries: ArchiveEntries; kind: ArchiveKind } | { ok: false; error: string }> {
  const info = await stat(archivePath).catch(() => null);
  if (!info || !info.isFile()) return { ok: false, error: '文件不存在' };

  const kind = archiveKindOf(archivePath);
  if (!kind) return { ok: false, error: '只支持 zip / 7z / rar / tar / tar.gz / tgz / gz' };

  if (info.size > MAX_ARCHIVE_BYTES) {
    return { ok: false, error: `压缩包 ${(info.size / 1024 / 1024).toFixed(0)} MB，超过 512 MB 上限` };
  }

  if (kind === 'zip') {
    try {
      const buffer = new Uint8Array(await readFile(archivePath));
      return { ok: true, entries: unzipSync(buffer), kind };
    } catch (err) {
      return { ok: false, error: `解压失败：${(err as Error).message}` };
    }
  }

  const via7z = await readEntriesVia7z(archivePath, kind);
  if (!via7z.ok) return { ok: false, error: via7z.error };
  return { ok: true, entries: via7z.entries, kind };
}

export interface BatchItemResult {
  archivePath: string;
  name: string;
  /** 这一次装的来源是压缩包还是文件夹（界面用来标注） */
  kind?: 'archive' | 'folder';
  ok: boolean;
  error?: string;
  modRoot?: string;
  written?: number;
  backupPath?: string | null;
  ordered?: boolean;
  /** 写进加载顺序时是否启用（ordered 为 false 时无意义） */
  enabled?: boolean;
}

export interface InstallManyOptions {
  modsDir: string;
  trashDir: string;
  orderFile: string;
  addToOrder: boolean;
  /** 写进加载顺序时是启用还是禁用（禁用会在行首加 `--`）；不传按启用算 */
  orderEnabled?: boolean;
  /** 按压缩包绝对路径给出的来源信息，装完写进模组目录，用于识别「已安装」 */
  sources?: Record<string, { modId: number; fileId: number | null; version: string | null }>;
}

/**
 * 批量安装：一个一个来，单个失败只记在它自己那一行，不影响后面的包。
 *
 * 不并发的原因：多个包可能落到同名目录（同一模组的不同版本），并发会互相覆盖；
 * 而且顺序文件是「读-改-写」，并发写会丢别人的修改。
 */
export async function installMany(archivePaths: string[], opts: InstallManyOptions): Promise<BatchItemResult[]> {
  const results: BatchItemResult[] = [];

  for (const archivePath of archivePaths) {
    const name = basename(archivePath);
    // 拖进来的可能是压缩包，也可能是文件夹（B 站整合包、手动解压的目录），
    // 用磁盘上的真实类型判断，不靠扩展名猜
    const isDir = await stat(archivePath).then((s) => s.isDirectory()).catch(() => false);

    let outcome: InstallOutcome;
    if (isDir) {
      outcome = await installFolder(archivePath, {
        modsDir: opts.modsDir,
        trashDir: opts.trashDir,
        replace: true,
      });
    } else {
      const read = await readArchive(archivePath);
      if (!read.ok) {
        results.push({ archivePath, name, kind: 'archive', ok: false, error: read.error });
        continue;
      }

      const plan = planFromEntries(read.entries, name);
      outcome = await installEntries(read.entries, plan, {
        modsDir: opts.modsDir,
        trashDir: opts.trashDir,
        replace: true,
      });
    }
    if (!outcome.ok) {
      results.push({ archivePath, name, kind: isDir ? 'folder' : 'archive', ok: false, error: outcome.error ?? '安装失败' });
      continue;
    }

    let ordered = false;
    let enabled = false;
    // dmf / base 落地后不写顺序文件：DML 自己加载它们，写进去游戏起不来。
    // 装这两个目录本身是允许的（多半是在更新框架），只是不登记。
    if (opts.addToOrder && !isReservedFolder(outcome.modRoot)) {
      const current = (await readTextFile(opts.orderFile)) ?? '';
      const appended = appendMod(current, outcome.modRoot);
      const wantEnabled = opts.orderEnabled !== false;
      // 追加进来默认是启用的；要「装好但不启用」就把刚写的这一行改成 `--` 开头
      const edit = appended.changed && !wantEnabled ? setEnabled(appended.text, outcome.modRoot, false) : appended;
      if (edit.changed) {
        await writeFileAtomic(opts.orderFile, edit.text);
        ordered = true;
        enabled = wantEnabled;
      }
    }

    // 来源信息写在模组目录里（而不是集中一个索引文件），卸载/覆盖时自然跟着目录走
    const source = opts.sources?.[archivePath];
    if (source) {
      await writeSourceMeta(outcome.targetDir, {
        modId: source.modId,
        fileId: source.fileId,
        version: source.version,
        installedAt: Date.now(),
      }).catch(() => {});
    }

    results.push({
      archivePath,
      name,
      kind: isDir ? 'folder' : 'archive',
      ok: true,
      modRoot: outcome.modRoot,
      written: outcome.written,
      backupPath: outcome.backupPath,
      ordered,
      enabled,
    });
  }

  return results;
}