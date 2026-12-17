/**
 * Darktide Mod Loader（DML）的特殊安装。
 *
 * 它和普通模组不是一回事。普通模组解压进 `mods/<名字>` 就完事；DML 必须解到
 * **游戏根目录** —— `binaries/mod_loader`、`tools/`、`mods/mod_load_order.txt`
 * 都在根上，装进 mods 里游戏根本读不到，只会在 mods 底下留一个谁也不认识的目录。
 *
 * 这里的规则直接照抄官方说明：
 * 1. 文件复制到游戏目录，与已有文件同名就覆盖；
 * 2. 已有的 `mods/mod_load_order.txt` 要保留，别把用户的模组列表冲掉；
 * 3. 装完要跑一次 `toggle_darktide_mods.bat` 打补丁 —— 那一步在主进程里走
 *    已有的「模组总开关」，这里只管把文件放对位置。
 *
 * 覆盖前一律先备份进回收站：DML 更新失败或选错包时，用户还能拿回旧文件。
 */
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { trashStamp } from './install.ts';
import type { ZipPlan } from './zipPlan.ts';

/** 认得出来的两个特征文件（路径都转小写比较，Windows 不区分大小写） */
const MARKER_BINARY = 'binaries/mod_loader';
const MARKER_TOGGLE = 'toggle_darktide_mods.bat';

/** 加载顺序文件：DML 包里带一份，但绝不能盖掉用户自己的 */
const ORDER_FILE = 'mods/mod_load_order.txt';

export interface LoaderHit {
  /** 是不是 Mod Loader 包 */
  isLoader: boolean;
  /** 判定的依据，写进日志用 */
  reason: string;
}

/**
 * 判断一个包是不是 DML。
 *
 * 只认两条铁证，宁可漏判也不误判：误判会把普通模组推去写游戏根目录，
 * 那是真的会弄坏游戏目录；漏判最多是用户看到「这个包没有 .mod」再自己想办法。
 */
export function detectModLoader(files: { targetPath: string }[]): LoaderHit {
  const lower = files.map((f) => f.targetPath.replace(/\\/g, '/').toLowerCase());

  if (lower.includes(MARKER_BINARY)) {
    return { isLoader: true, reason: `包含 ${MARKER_BINARY}` };
  }

  // 有些版本把 mod_loader 放在别的层，靠补丁脚本 + mods 目录一起认
  const hasToggle = lower.includes(MARKER_TOGGLE);
  const hasModsSide = lower.some((p) => p.startsWith('mods/'));
  if (hasToggle && hasModsSide) {
    return { isLoader: true, reason: `包含 ${MARKER_TOGGLE} 与 mods 目录` };
  }

  return { isLoader: false, reason: '' };
}

export interface LoaderInstallOptions {
  /** 游戏根目录（不是 mods） */
  gameDir: string;
  /** 回收站根目录，覆盖掉的旧文件备份到这里 */
  trashDir: string;
}

export interface LoaderInstallOutcome {
  ok: boolean;
  /** 新写入的文件数 */
  written: number;
  /** 覆盖掉的文件数（旧的都已备份） */
  replaced: number;
  /** 因为内容一样而跳过的文件数 */
  same: number;
  bytes: number;
  /** 是否保留了用户原有的 mod_load_order.txt */
  keptOrderFile: boolean;
  /** 这次的备份目录（没有覆盖任何文件时为 null） */
  backupDir: string | null;
  error?: string;
}

function assertInsideGame(gameDir: string, target: string): void {
  const base = gameDir.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const t = target.replace(/\\/g, '/').toLowerCase();
  if (t !== base && !t.startsWith(`${base}/`)) {
    throw new Error(`拒绝写入游戏目录之外的路径：${target}`);
  }
}

async function isFile(p: string): Promise<boolean> {
  return stat(p).then((s) => s.isFile()).catch(() => false);
}

/**
 * 把 DML 落进游戏目录。
 *
 * 每个文件单独判断：目标不存在就直接写；已存在且内容一样就跳过（重复装同一版不会
 * 产生垃圾备份）；已存在且内容不同，先复制进回收站再覆盖，写坏了还能捞回来。
 */
export async function installModLoader(
  entries: Record<string, Uint8Array>,
  plan: ZipPlan,
  opts: LoaderInstallOptions,
): Promise<LoaderInstallOutcome> {
  const fail = (error: string): LoaderInstallOutcome => ({
    ok: false, written: 0, replaced: 0, same: 0, bytes: 0, keptOrderFile: false, backupDir: null, error,
  });

  if (!plan.ok) return fail(plan.warnings[0] ?? '压缩包体检未通过');
  if (plan.files.length === 0) return fail('压缩包里没有可安装的文件');

  const gameInfo = await stat(opts.gameDir).catch(() => null);
  if (!gameInfo?.isDirectory()) return fail('游戏目录不存在，先在设置里重新选一次');

  let backupDir: string | null = null;
  const backupOf = async (rel: string, srcPath: string): Promise<string> => {
    if (!backupDir) {
      const base = join(opts.trashDir, `modloader-${trashStamp()}`);
      let dir = base;
      // 同一秒里连装两次也不会撞名
      for (let i = 2; await stat(dir).then(() => true).catch(() => false); i++) dir = `${base}-${i}`;
      backupDir = dir;
      await mkdir(dir, { recursive: true });
    }
    const dest = join(backupDir, rel);
    assertInsideGame(backupDir, dest);
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(srcPath, dest);
    return dest;
  };

  let written = 0;
  let replaced = 0;
  let same = 0;
  let bytes = 0;
  let keptOrderFile = false;

  for (const file of plan.files) {
    const data = entries[file.archivePath];
    if (!data) continue;

    const rel = file.targetPath.replace(/\\/g, '/');
    const dest = join(opts.gameDir, rel);
    assertInsideGame(opts.gameDir, dest);

    const exists = await isFile(dest);

    // 用户的加载顺序是他自己排的，包里的那份只是初始模板
    if (exists && rel.toLowerCase() === ORDER_FILE) {
      keptOrderFile = true;
      continue;
    }

    if (exists) {
      const old = await readFile(dest).catch(() => null);
      if (old && old.length === data.length && old.equals(Buffer.from(data))) {
        same++;
        continue;
      }
      await backupOf(rel, dest);
      replaced++;
    }

    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, data);
    written++;
    bytes += data.length;
  }

  if (written === 0 && replaced === 0 && same === 0) {
    return { ...fail('没有写入任何文件'), keptOrderFile };
  }

  return { ok: true, written, replaced, same, bytes, keptOrderFile, backupDir };
}