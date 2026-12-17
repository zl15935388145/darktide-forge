/**
 * 把选中的模组打成一个整合包（zip）。
 *
 * 为什么单独一个模块：打包要碰磁盘、要调外部进程，但它的产出（包里有哪几个条目、
 * 不含文件时还剩什么）是能被自动验证的 —— 放进 core 里就能用临时目录跑真打包，
 * 不必开着界面点保存框。
 *
 * 两条路线：
 *   1. 内置 7za.exe（vendor/7z）：流式压缩，几百 MB 的模组也不进内存；
 *   2. 一个 7-Zip 都找不到时退回 fflate：整包读进内存，先按体积上限挡一道。
 *
 * 包内结构（相对 zip 根）：
 *   manifest.json        清单
 *   README.txt           说明
 *   mod_load_order.txt   加载顺序（原样复制，存在才带）
 *   mods/<目录>/...       模组文件（includeFiles 为 true 才有）
 *
 * 「mods/」这一层是刻意留的：用户拿到包解压后，直接把 mods 里的文件夹拖进游戏目录，
 * 不会和自己的 mods 目录混在一起；同时也不会被本工具的安装器误认成一个叫 mods 的模组。
 */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { zipSync } from 'fflate';

/** fflate 兜底的内存上限：整包会全读进内存，再大就劝用户装个 7-Zip */
export const PACK_MEMORY_LIMIT = 512 * 1024 * 1024;

export interface WritePackOptions {
  /** mods 目录绝对路径 */
  modsDir: string;
  /** 加载顺序文件绝对路径 */
  orderFile: string;
  /** 要打进去的目录名（调用方负责校验是 mods 下真实存在的目录） */
  folders: string[];
  includeFiles: boolean;
  /** manifest.json 的完整文本 */
  manifest: string;
  /** README.txt 的完整文本 */
  readme: string;
  /** 目标 zip 的绝对路径 */
  target: string;
  /** 7za.exe 路径；null 表示走 fflate 兜底 */
  sevenZipExe: string | null;
  /** 兜底时用来判断会不会吃爆内存的估算体积（字节） */
  estimatedBytes: number;
  /** 覆盖内存上限，测试用 */
  memoryLimit?: number;
}

export type WritePackResult = { ok: true; bytes: number } | { ok: false; message: string };

/**
 * 往同一个包里追加条目。archive 传绝对路径；cwd 决定包内相对路径，entries 一律传相对名。
 *
 * `-tzip` 是必须的：7za 默认按扩展名猜格式，显式给更稳；
 * `-bso0 -bsp0` 关掉正常输出与进度条，出错信息只在 stderr 里。
 */
function run7zAdd(
  exe: string,
  archive: string,
  cwd: string,
  entries: string[],
): Promise<{ ok: true } | { ok: false; error: string }> {
  const args = ['a', '-tzip', '-mx=5', '-y', '-bso0', '-bsp0', archive, ...entries];
  return new Promise((resolve) => {
    execFile(
      exe,
      args,
      { cwd, windowsHide: true, timeout: 15 * 60 * 1000, maxBuffer: 4 * 1024 * 1024 },
      (err, _stdout, stderr) => {
        if (err) {
          const last = String(stderr || '')
            .split(/\r?\n/)
            .map((s) => s.trim())
            .filter(Boolean)
            .pop();
          resolve({ ok: false, error: last || err.message });
          return;
        }
        resolve({ ok: true });
      },
    );
  });
}

/** 兜底路径：把一个目录读成 zip 条目，键名 `prefix/相对路径`，分隔符统一用 / */
async function readTreeForZip(root: string, prefix: string, acc: Record<string, Uint8Array>): Promise<void> {
  const list = await readdir(root, { withFileTypes: true });
  for (const ent of list) {
    const full = join(root, ent.name);
    if (ent.isDirectory()) {
      await readTreeForZip(full, `${prefix}/${ent.name}`, acc);
      continue;
    }
    if (!ent.isFile()) continue;
    acc[`${prefix}/${ent.name}`] = new Uint8Array(await readFile(full));
  }
}

export async function writeModPack(opts: WritePackOptions): Promise<WritePackResult> {
  const limit = opts.memoryLimit ?? PACK_MEMORY_LIMIT;
  const orderExists = existsSync(opts.orderFile);
  const meta = ['manifest.json', 'README.txt'];

  // 清单与说明先写临时目录，再由 7za 从那个目录追加：条目名才是干净的 manifest.json，
  // 不会带上盘符或临时目录前缀
  let metaDir: string | null = null;
  try {
    if (!opts.sevenZipExe) {
      if (opts.includeFiles && opts.estimatedBytes > limit) {
        return {
          ok: false,
          message: `要打包的内容约 ${Math.round(opts.estimatedBytes / 1024 / 1024)} MB，超过 ${Math.round(limit / 1024 / 1024)} MB 的内存上限。装一个 7-Zip（或重新安装本工具，带上内置 7za）再导出`,
        };
      }
      const acc: Record<string, Uint8Array> = {
        'manifest.json': new Uint8Array(Buffer.from(opts.manifest, 'utf8')),
        'README.txt': new Uint8Array(Buffer.from(opts.readme, 'utf8')),
      };
      if (orderExists) {
        acc[`${basename(opts.modsDir)}/mod_load_order.txt`] = new Uint8Array(await readFile(opts.orderFile));
      }
      if (opts.includeFiles) {
        for (const folder of opts.folders) {
          await readTreeForZip(join(opts.modsDir, folder), `mods/${folder}`, acc);
        }
      }
      await writeFile(opts.target, zipSync(acc, { level: 6 }));
      const info = await stat(opts.target);
      return { ok: true, bytes: info.size };
    }

    metaDir = await mkdtemp(join(tmpdir(), 'forge-pack-'));
    await writeFile(join(metaDir, 'manifest.json'), opts.manifest, 'utf8');
    await writeFile(join(metaDir, 'README.txt'), opts.readme, 'utf8');

    // 包内统一带 mods/ 这一层：cwd 因此设成 mods 的上一级，7za 才会把
    // 「mods/Alpha」原样写进包里（cwd 设成 mods 会丢掉这层前缀）
    const parent = dirname(opts.modsDir);
    const prefix = basename(opts.modsDir);
    if (opts.includeFiles) {
      const entries = opts.folders.map((folder) => `${prefix}/${folder}`);
      if (orderExists) entries.push(`${prefix}/mod_load_order.txt`);
      const added = await run7zAdd(opts.sevenZipExe, opts.target, parent, entries);
      if (!added.ok) {
        await rm(opts.target, { force: true }).catch(() => {});
        return { ok: false, message: `打包失败：${added.error}` };
      }
    } else if (orderExists) {
      // 不含文件时也要带上加载顺序：光看清单看不出谁先谁后
      const added = await run7zAdd(opts.sevenZipExe, opts.target, parent, [`${prefix}/mod_load_order.txt`]);
      if (!added.ok) {
        await rm(opts.target, { force: true }).catch(() => {});
        return { ok: false, message: `打包失败：${added.error}` };
      }
    }

    const addedMeta = await run7zAdd(opts.sevenZipExe, opts.target, metaDir, meta);
    if (!addedMeta.ok) {
      await rm(opts.target, { force: true }).catch(() => {});
      return { ok: false, message: `打包失败：${addedMeta.error}` };
    }

    const info = await stat(opts.target);
    return { ok: true, bytes: info.size };
  } catch (err) {
    // 打包到一半抛异常时留下的半截 zip 不能留给用户，清掉再报错
    await rm(opts.target, { force: true }).catch(() => {});
    return { ok: false, message: (err as Error).message };
  } finally {
    if (metaDir) await rm(metaDir, { recursive: true, force: true }).catch(() => {});
  }
}