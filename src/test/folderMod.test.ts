import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import {
  FOLDER_LIMITS,
  copyFolderTree,
  findModFolders,
  isModFolderNames,
  looksLikeModFolder,
  scanFolder,
} from '../core/folderMod.ts';
import { installFolder, installMany } from '../core/install.ts';

async function makeSandbox() {
  const root = await mkdtemp(join(tmpdir(), 'forge-folder-'));
  const modsDir = join(root, 'mods');
  const trashDir = join(root, 'trash');
  await mkdir(modsDir, { recursive: true });
  return { root, modsDir, trashDir };
}

/** 造一个模组目录：目录名 + 同名 .mod + 随便一个脚本文件 */
async function makeMod(parent: string, name: string): Promise<string> {
  const dir = join(parent, name);
  await mkdir(join(dir, 'scripts'), { recursive: true });
  await writeFile(join(dir, `${name}.mod`), `return { name = "${name}" }`, 'utf8');
  await writeFile(join(dir, 'scripts', 'init.lua'), 'print("hi")', 'utf8');
  return dir;
}

const exists = (p: string) => stat(p).then(() => true).catch(() => false);

test('文件夹识别：有 .mod 或 info.json 才算模组目录', () => {
  assert.equal(isModFolderNames(['FancyHud.mod', 'scripts']), true);
  assert.equal(isModFolderNames(['info.json']), true);
  assert.equal(isModFolderNames(['INFO.JSON']), true, '大小写不敏感');
  assert.equal(isModFolderNames(['readme.txt', 'scripts']), false);
  assert.equal(isModFolderNames([]), false);
});

test('文件夹识别：读磁盘上的目录内容', async () => {
  const { root } = await makeSandbox();
  try {
    const dir = await makeMod(root, 'FancyHud');
    assert.equal(await looksLikeModFolder(dir), true);
    assert.equal(await looksLikeModFolder(join(root, 'mods')), false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('找模组目录：拖单个模组文件夹，就返回它自己', async () => {
  const { root } = await makeSandbox();
  try {
    const dir = await makeMod(root, 'FancyHud');
    const search = await findModFolders(dir);
    assert.deepEqual(search.found, [dir]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('找模组目录：整合包套一层 mods/ 也能整包拖进来', async () => {
  const { root } = await makeSandbox();
  try {
    const pack = join(root, '某整合包');
    const mods = join(pack, 'mods');
    await mkdir(mods, { recursive: true });
    const a = await makeMod(mods, 'ModA');
    const b = await makeMod(mods, 'ModB');
    await makeMod(mods, 'dmf');
    // 整合包里常见的杂物：不该被当成模组
    await writeFile(join(pack, '说明.txt'), 'x', 'utf8');
    await mkdir(join(pack, '备份'), { recursive: true });

    const search = await findModFolders(pack);
    assert.deepEqual(search.found.sort(), [a, b, join(mods, 'dmf')].sort());
    assert.equal(search.truncated, false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('找模组目录：没有 .mod 的目录返回空，不误报', async () => {
  const { root } = await makeSandbox();
  try {
    const empty = join(root, '空文件夹');
    await mkdir(join(empty, 'scripts'), { recursive: true });
    await writeFile(join(empty, 'readme.txt'), 'x', 'utf8');
    const search = await findModFolders(empty);
    assert.deepEqual(search.found, []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('扫描文件夹：文件数、体积、样例路径都对', async () => {
  const { root } = await makeSandbox();
  try {
    const dir = await makeMod(root, 'FancyHud');
    const scan = await scanFolder(dir);
    assert.equal(scan.fileCount, 2);
    assert.ok(scan.totalBytes > 0);
    assert.equal(scan.truncated, false);
    assert.deepEqual(scan.sample.sort(), ['FancyHud.mod', 'scripts/init.lua']);
    assert.deepEqual(scan.warnings, []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('扫描文件夹：文件数超过上限时标记 truncated', async () => {
  const { root } = await makeSandbox();
  try {
    const dir = join(root, 'BigMod');
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'BigMod.mod'), 'x', 'utf8');
    for (let i = 0; i < 5; i++) await writeFile(join(dir, `f${i}.lua`), 'x', 'utf8');

    const scan = await scanFolder(dir, { ...FOLDER_LIMITS, maxFiles: 3 });
    assert.equal(scan.truncated, true);
    assert.equal(scan.fileCount, 3);
    assert.match(scan.warnings.join(), /文件数超过/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('复制文件夹：目录结构原样搬过去，内容一致', async () => {
  const { root } = await makeSandbox();
  try {
    const src = await makeMod(root, 'FancyHud');
    const dest = join(root, 'out');
    await mkdir(dest, { recursive: true });

    const copied = await copyFolderTree(src, dest);
    assert.equal(copied.files, 2);
    assert.equal(await readFile(join(dest, 'scripts', 'init.lua'), 'utf8'), 'print("hi")');
    assert.equal(await exists(join(dest, 'FancyHud.mod')), true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('安装文件夹：落到 mods/<文件夹名>，临时目录不残留', async () => {
  const { root, modsDir, trashDir } = await makeSandbox();
  try {
    const src = await makeMod(root, 'FancyHud');
    const outcome = await installFolder(src, { modsDir, trashDir });

    assert.equal(outcome.ok, true, outcome.error);
    assert.equal(outcome.modRoot, 'FancyHud');
    assert.equal(outcome.written, 2);
    assert.equal(outcome.backupPath, null);
    assert.equal(await readFile(join(modsDir, 'FancyHud', 'scripts', 'init.lua'), 'utf8'), 'print("hi")');
    const leftover = (await readdir(modsDir)).filter((n) => n.startsWith('.forge-tmp'));
    assert.deepEqual(leftover, [], '临时目录必须被 rename 掉');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('安装文件夹：没有 .mod / info.json 直接拒绝，占盘也不占', async () => {
  const { root, modsDir, trashDir } = await makeSandbox();
  try {
    const src = join(root, 'NotAMod');
    await mkdir(src, { recursive: true });
    await writeFile(join(src, 'readme.txt'), 'x', 'utf8');

    const outcome = await installFolder(src, { modsDir, trashDir });
    assert.equal(outcome.ok, false);
    assert.match(outcome.error ?? '', /\.mod/);
    assert.equal(await exists(join(modsDir, 'NotAMod')), false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('安装文件夹：已经在 mods 目录里的文件夹不再重复装', async () => {
  const { root, modsDir, trashDir } = await makeSandbox();
  try {
    const src = await makeMod(modsDir, 'FancyHud');
    const outcome = await installFolder(src, { modsDir, trashDir });
    assert.equal(outcome.ok, false);
    assert.match(outcome.error ?? '', /已经在 mods 目录里/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('安装文件夹：同名目录覆盖时旧版本进回收站', async () => {
  const { root, modsDir, trashDir } = await makeSandbox();
  try {
    const old = join(modsDir, 'FancyHud');
    await mkdir(old, { recursive: true });
    await writeFile(join(old, 'old.txt'), 'v1', 'utf8');

    const src = await makeMod(root, 'FancyHud');
    const outcome = await installFolder(src, { modsDir, trashDir, replace: true });

    assert.equal(outcome.ok, true, outcome.error);
    assert.ok(outcome.backupPath, '覆盖安装必须把旧目录放进回收站');
    assert.equal(await readFile(join(outcome.backupPath!, 'old.txt'), 'utf8'), 'v1');
    assert.equal(await exists(join(modsDir, 'FancyHud', 'old.txt')), false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('批量安装：压缩包和文件夹混在一批里都能装，结果带 kind', async () => {
  const { root, modsDir, trashDir } = await makeSandbox();
  try {
    const folder = await makeMod(root, 'FromFolder');

    const zipPath = join(root, 'FromZip.zip');
    const entries: Record<string, Uint8Array> = {
      'FromZip/FromZip.mod': strToU8('x'),
    };
    await writeFile(zipPath, zipSync(entries));

    const orderFile = join(root, 'mod_load_order.txt');
    const results = await installMany([folder, zipPath], { modsDir, trashDir, orderFile, addToOrder: true });

    assert.equal(results.length, 2);
    assert.deepEqual(results.map((r) => r.kind), ['folder', 'archive']);
    assert.equal(results[0].ok, true, results[0].error);
    assert.equal(results[1].ok, true, results[1].error);
    assert.equal(await exists(join(modsDir, 'FromFolder', 'FromFolder.mod')), true);
    assert.equal(await exists(join(modsDir, 'FromZip', 'FromZip.mod')), true);

    const order = await readFile(orderFile, 'utf8');
    assert.match(order, /FromFolder/);
    assert.match(order, /FromZip/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('批量安装：文件夹装失败不影响后面的包', async () => {
  const { root, modsDir, trashDir } = await makeSandbox();
  try {
    const bad = join(root, 'NotAMod');
    await mkdir(bad, { recursive: true });
    await writeFile(join(bad, 'readme.txt'), 'x', 'utf8');

    const zipPath = join(root, 'Good.zip');
    await writeFile(zipPath, zipSync({ 'Good/Good.mod': strToU8('x') }));

    const results = await installMany([bad, zipPath], {
      modsDir,
      trashDir,
      orderFile: join(root, 'order.txt'),
      addToOrder: false,
    });

    assert.equal(results[0].ok, false);
    assert.equal(results[1].ok, true, results[1].error);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});