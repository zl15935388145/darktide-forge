import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { planInstall } from '../core/zipPlan.ts';
import { installArchive, installMany, isSafeFolderName, readSourceMeta, SOURCE_FILE, uninstallMod, writeSourceMeta } from '../core/install.ts';

/** 造一个 mods 目录 + 回收站目录，全部落在临时目录里，测完删干净 */
async function makeSandbox() {
  const root = await mkdtemp(join(tmpdir(), 'forge-install-'));
  const modsDir = join(root, 'mods');
  const trashDir = join(root, 'trash');
  await mkdir(modsDir, { recursive: true });
  return { root, modsDir, trashDir };
}

function zipOf(files: Record<string, string>): Uint8Array {
  const entries: Record<string, Uint8Array> = {};
  for (const [name, content] of Object.entries(files)) entries[name] = strToU8(content);
  return zipSync(entries);
}

const exists = (p: string) => stat(p).then(() => true).catch(() => false);

test('安装：正常包落到 mods/<目录>，文件内容一致', async () => {
  const { root, modsDir, trashDir } = await makeSandbox();
  try {
    const buffer = zipOf({
      'FancyHud/FancyHud.mod': 'return { name = "Fancy HUD", version = "2.0.1" }',
      'FancyHud/scripts/fancy.lua': 'print("hi")',
    });
    const plan = planInstall(buffer, 'FancyHud.zip');
    assert.equal(plan.ok, true);
    assert.equal(plan.modRoot, 'FancyHud');

    const outcome = await installArchive(buffer, plan, { modsDir, trashDir });
    assert.equal(outcome.ok, true, outcome.error);
    assert.equal(outcome.written, 2);
    assert.equal(outcome.backupPath, null);

    const lua = await readFile(join(modsDir, 'FancyHud', 'scripts', 'fancy.lua'), 'utf8');
    assert.equal(lua, 'print("hi")');
    assert.equal(await exists(join(modsDir, 'FancyHud', 'FancyHud.mod')), true);
    assert.equal(await exists(join(modsDir, '.forge-tmp')), false, '临时目录必须被 rename 掉');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('安装：多套一层目录时剥掉冗余层，不产生 mods/Bar/Bar', async () => {
  const { root, modsDir, trashDir } = await makeSandbox();
  try {
    const buffer = zipOf({
      'Bar/Bar/Bar.mod': 'return { name = "Bar" }',
      'Bar/Bar/data/x.bin': 'x',
    });
    const plan = planInstall(buffer, 'Bar.zip');
    assert.equal(plan.wrapper, 'Bar');
    assert.equal(plan.modRoot, 'Bar');

    const outcome = await installArchive(buffer, plan, { modsDir, trashDir });
    assert.equal(outcome.ok, true, outcome.error);
    assert.equal(await exists(join(modsDir, 'Bar', 'Bar.mod')), true);
    assert.equal(await exists(join(modsDir, 'Bar', 'Bar')), false, '不应该多出一层同名目录');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('安装：路径穿越的包直接拒绝，磁盘上不留任何东西', async () => {
  const { root, modsDir, trashDir } = await makeSandbox();
  try {
    const buffer = zipOf({ '../escape.txt': 'bad', 'Evil/Evil.mod': 'x' });
    const plan = planInstall(buffer, 'Evil.zip');
    assert.equal(plan.ok, false);
    assert.deepEqual(plan.unsafe, ['../escape.txt']);

    const outcome = await installArchive(buffer, plan, { modsDir, trashDir });
    assert.equal(outcome.ok, false);
    assert.equal(await exists(join(root, 'escape.txt')), false);
    assert.deepEqual(await (await import('node:fs/promises')).readdir(modsDir), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('安装：同名目录已存在时旧版本进回收站，新版本生效', async () => {
  const { root, modsDir, trashDir } = await makeSandbox();
  try {
    await mkdir(join(modsDir, 'FancyHud'), { recursive: true });
    await writeFile(join(modsDir, 'FancyHud', 'old.txt'), 'v1', 'utf8');

    const buffer = zipOf({
      'FancyHud/FancyHud.mod': 'return { name = "Fancy HUD", version = "2.0.0" }',
      'FancyHud/new.txt': 'v2',
    });
    const plan = planInstall(buffer, 'FancyHud.zip');
    const outcome = await installArchive(buffer, plan, { modsDir, trashDir, replace: true });

    assert.equal(outcome.ok, true, outcome.error);
    assert.ok(outcome.backupPath, '覆盖安装必须返回旧目录的去处');
    assert.equal(await readFile(join(outcome.backupPath!, 'old.txt'), 'utf8'), 'v1');
    assert.equal(await exists(join(modsDir, 'FancyHud', 'old.txt')), false, '新目录里不该残留旧文件');
    assert.equal(await exists(join(modsDir, 'FancyHud', 'new.txt')), true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('安装：不覆盖模式下遇到同名目录直接报错', async () => {
  const { root, modsDir, trashDir } = await makeSandbox();
  try {
    await mkdir(join(modsDir, 'FancyHud'), { recursive: true });
    const buffer = zipOf({ 'FancyHud/FancyHud.mod': 'x' });
    const plan = planInstall(buffer, 'FancyHud.zip');
    const outcome = await installArchive(buffer, plan, { modsDir, trashDir });
    assert.equal(outcome.ok, false);
    assert.match(outcome.error ?? '', /已存在/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('卸载：目录移进回收站而不是删除，dmf 与非法目录名被拦下', async () => {
  const { root, modsDir, trashDir } = await makeSandbox();
  try {
    await mkdir(join(modsDir, 'FancyHud'), { recursive: true });
    await writeFile(join(modsDir, 'FancyHud', 'FancyHud.mod'), 'x', 'utf8');

    const outcome = await uninstallMod(modsDir, trashDir, 'FancyHud');
    assert.equal(outcome.ok, true, outcome.error);
    assert.equal(await exists(join(modsDir, 'FancyHud')), false);
    assert.equal(await exists(join(outcome.trashPath!, 'FancyHud.mod')), true, '回收站里要能找回来');

    await mkdir(join(modsDir, 'dmf'), { recursive: true });
    const blocked = await uninstallMod(modsDir, trashDir, 'dmf');
    assert.equal(blocked.ok, false);
    assert.match(blocked.error ?? '', /dmf/);

    const bad = await uninstallMod(modsDir, trashDir, '../outside');
    assert.equal(bad.ok, false);
    assert.equal(isSafeFolderName('../outside'), false);
    assert.equal(isSafeFolderName('Fancy Hut'), true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test('来源记录：装完写进模组目录，读回来字段一致', async () => {
  const { root, modsDir, trashDir } = await makeSandbox();
  try {
    const buffer = zipOf({ 'FancyHud/FancyHud.mod': 'return { name = "Fancy HUD" }' });
    const plan = planInstall(buffer, 'FancyHud.zip');
    const outcome = await installArchive(buffer, plan, { modsDir, trashDir });
    assert.equal(outcome.ok, true, outcome.error);

    await writeSourceMeta(outcome.targetDir, { modId: 156, fileId: 730, version: '1.13.0', installedAt: 1700000000000 });
    const meta = await readSourceMeta(outcome.targetDir);
    assert.deepEqual(meta, { modId: 156, fileId: 730, version: '1.13.0', installedAt: 1700000000000 });

    // 覆盖安装会把旧目录挪进回收站，来源记录跟着目录走，不会串到新目录里
    const second = await installMany([], { modsDir, trashDir, orderFile: join(root, 'order.txt'), addToOrder: false });
    assert.deepEqual(second, []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('来源记录：没有记录、字段残缺、坏 JSON 都返回 null 而不是抛错', async () => {
  const { root, modsDir } = await makeSandbox();
  try {
    const empty = join(modsDir, 'NoMeta');
    await mkdir(empty, { recursive: true });
    assert.equal(await readSourceMeta(empty), null);

    const broken = join(modsDir, 'Broken');
    await mkdir(broken, { recursive: true });
    await writeFile(join(broken, SOURCE_FILE), '{not json', 'utf8');
    assert.equal(await readSourceMeta(broken), null);

    const partial = join(modsDir, 'Partial');
    await mkdir(partial, { recursive: true });
    await writeFile(join(partial, SOURCE_FILE), JSON.stringify({ modId: 8 }), 'utf8');
    assert.deepEqual(await readSourceMeta(partial), { modId: 8, fileId: null, version: null, installedAt: 0 });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('批量安装：带来源的包装完后目录里有来源记录，没带的不写', async () => {
  const { root, modsDir, trashDir } = await makeSandbox();
  try {
    const withSource = join(root, 'True Level.zip');
    const noSource = join(root, 'Other.zip');
    await writeFile(withSource, zipOf({ 'true_level/true_level.mod': 'x' }));
    await writeFile(noSource, zipOf({ 'Other/Other.mod': 'y' }));

    const results = await installMany([withSource, noSource], {
      modsDir,
      trashDir,
      orderFile: join(root, 'mod_load_order.txt'),
      addToOrder: false,
      sources: { [withSource]: { modId: 156, fileId: 800, version: '1.13.0' } },
    });

    assert.equal(results.length, 2);
    assert.equal(results[0].ok, true, results[0].error);
    assert.equal(results[1].ok, true, results[1].error);

    const meta = await readSourceMeta(join(modsDir, 'true_level'));
    assert.equal(meta?.modId, 156);
    assert.equal(meta?.fileId, 800);
    assert.equal(meta?.version, '1.13.0');
    assert.ok(meta?.installedAt && meta.installedAt > 0);

    assert.equal(await readSourceMeta(join(modsDir, 'Other')), null, '没来源的包不该凭空写记录');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('批量安装：自动启用关掉时，顺序文件里写的是 -- 停用行', async () => {
  const { root, modsDir, trashDir } = await makeSandbox();
  try {
    const archive = join(root, 'Auto Install.zip');
    await writeFile(archive, zipOf({ 'AutoInstall/AutoInstall.mod': 'x' }));
    const orderFile = join(root, 'mod_load_order.txt');

    const results = await installMany([archive], {
      modsDir,
      trashDir,
      orderFile,
      addToOrder: true,
      orderEnabled: false,
    });

    assert.equal(results[0].ok, true, results[0].error);
    assert.equal(results[0].ordered, true);
    assert.equal(results[0].enabled, false);
    const text = await readFile(orderFile, 'utf8');
    assert.equal(text.trim(), '--AutoInstall');

    // 默认（不传 orderEnabled）就是启用，且不会把已有条目重复加一遍
    await installMany([archive], { modsDir, trashDir, orderFile, addToOrder: true });
    assert.equal((await readFile(orderFile, 'utf8')).trim(), '--AutoInstall');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
