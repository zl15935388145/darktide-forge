import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, writeFile, readFile, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scanMods, probeGame, readModInfo, parseModInfo, homepageOf, isSafeFolderName } from '../core/scanMods.ts';
import { listMods, parseLoadOrder, setEnabled, writeFileAtomic } from '../core/loadOrder.ts';

/** 造一个最简游戏目录：真实文件系统，不 mock，能证明扫盘与写盘都对 */
async function makeFakeGame() {
  const root = await mkdtemp(join(tmpdir(), 'forge-'));
  const mods = join(root, 'mods');
  await mkdir(mods, { recursive: true });

  for (const [folder, meta] of [
    ['dmf', 'return { name = "Darktide Mod Framework", version = "26.10.22", author = "Aussiemon" }'],
    ['NumericUI', 'return { name = "Numeric UI", version = "1.9.3", author = "Wobin" }'],
    ['custom_hud', 'return { name = "Custom HUD", version = "3.1.0" }'],
  ] as const) {
    await mkdir(join(mods, folder), { recursive: true });
    await writeFile(join(mods, folder, `${folder}.mod`), meta, 'utf8');
    await writeFile(join(mods, folder, 'data.bin'), Buffer.alloc(1024));
  }

  const orderText = ['settings_extension', 'NumericUI', '--custom_hud', ''].join('\r\n');
  await writeFile(join(mods, 'mod_load_order.txt'), orderText, 'utf8');
  await writeFile(join(root, 'toggle_darktide_mods.bat'), '@echo off', 'utf8');

  return { root, mods, orderFile: join(mods, 'mod_load_order.txt'), orderText };
}

test('扫盘：读到 .mod 里的名称与版本，顺序位次与启用状态正确', async () => {
  const { root, mods, orderFile } = await makeFakeGame();
  try {
    const text = await readFile(orderFile, 'utf8');
    const modsInOrder = listMods(parseLoadOrder(text));
    const order = new Map<string, { enabled: boolean; index: number }>();
    modsInOrder.forEach((m, index) => order.set(m.name.toLowerCase(), { enabled: m.enabled, index }));

    const list = await scanMods(mods, { order });
    const numeric = list.find((m) => m.folder === 'NumericUI');
    assert.equal(numeric?.name, 'Numeric UI');
    assert.equal(numeric?.version, '1.9.3');
    assert.equal(numeric?.author, 'Wobin');
    assert.equal(numeric?.enabled, true);
    assert.equal(numeric?.orderIndex, 2);

    const hud = list.find((m) => m.folder === 'custom_hud');
    assert.equal(hud?.enabled, false, '-- 前缀应识别为已禁用');
    assert.equal(hud?.orderIndex, 3);

    const dmf = list.find((m) => m.folder === 'dmf');
    assert.equal(dmf?.orderIndex, null, '未登记的模组位次为空');
    assert.ok((dmf?.bytes ?? 0) >= 1024);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('写盘：原子替换 + 生成 .bak + 保留 CRLF', async () => {
  const { root, orderFile, orderText } = await makeFakeGame();
  try {
    const next = setEnabled(orderText, 'custom_hud', true);
    assert.ok(next.changed);

    const { backupPath } = await writeFileAtomic(orderFile, next.text);
    const written = await readFile(orderFile, 'utf8');
    const backup = await readFile(backupPath!, 'utf8');

    assert.equal(written, next.text);
    assert.ok(written.includes('\r\ncustom_hud\r\n'));
    assert.equal(backup, orderText, '.bak 必须是改写前的内容');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('环境探测：缺件时逐条列出，不报「扫描失败」', async () => {
  const { root, mods } = await makeFakeGame();
  try {
    const probe = await probeGame(root);
    assert.equal(probe.ok, false);
    assert.equal(probe.hasToggleScript, true);
    assert.equal(probe.hasDmf, true);
    assert.equal(probe.missing.length, 2, '缺 mod_loader 与 bundle patch 两项');
    assert.ok(probe.missing.some((m) => m.includes('mod_loader')));

    await mkdir(join(root, 'binaries'), { recursive: true });
    await writeFile(join(root, 'binaries', 'mod_loader'), 'x');
    await mkdir(join(root, 'bundle'), { recursive: true });
    await writeFile(join(root, 'bundle', '9ba626afa44a3aa3.patch_999'), 'x');
    const full = await probeGame(root);
    assert.equal(full.ok, true);
    assert.equal(full.modsDir, mods);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('环境探测：「打没打补丁」看 .bak，不看 DML 自带的 .patch_ 素材', async () => {
  const { root } = await makeFakeGame();
  try {
    await mkdir(join(root, 'binaries'), { recursive: true });
    await writeFile(join(root, 'binaries', 'mod_loader'), 'x');
    await mkdir(join(root, 'bundle'), { recursive: true });
    // DML 自带的补丁素材：装过 DML 就一直在，撤了补丁它也不走
    await writeFile(join(root, 'bundle', '9ba626afa44a3aa3.patch_999'), 'x');
    await writeFile(join(root, 'bundle', 'bundle_database.data'), 'original');

    const off = await probeGame(root);
    assert.equal(off.hasPatchFile, true, '.patch_ 素材在');
    assert.equal(off.hasBundlePatch, false, '没有 .bak 就是没打过补丁');
    assert.equal(off.ok, true, '没打补丁属于正常使用状态，不算缺件');

    // dtkit-patch 打补丁时会留下 .bak
    await writeFile(join(root, 'bundle', 'bundle_database.data.bak'), 'original');
    assert.equal((await probeGame(root)).hasBundlePatch, true);

    // 撤补丁：还原 .data 并删 .bak，素材还在 —— 旧判据到这一步会仍然说「已打补丁」
    await rm(join(root, 'bundle', 'bundle_database.data.bak'));
    const back = await probeGame(root);
    assert.equal(back.hasBundlePatch, false);
    assert.equal(back.hasPatchFile, true);

    // 素材都没了：这才是真的装漏了
    await rm(join(root, 'bundle', '9ba626afa44a3aa3.patch_999'));
    const noAsset = await probeGame(root);
    assert.equal(noAsset.hasPatchFile, false);
    assert.ok(noAsset.missing.some((m) => m.includes('patch_')), '缺素材要列进清单');
    assert.equal(noAsset.ok, false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('写盘：失败不能留下临时文件', async () => {
  const { root, mods } = await makeFakeGame();
  try {
    const dir = join(mods, 'tmp-probe');
    await mkdir(dir, { recursive: true });
    const target = join(dir, 'x.txt');
    await writeFileAtomic(target, 'a');
    const files = (await import('node:fs/promises')).readdir(dir);
    const names = await files;
    assert.deepEqual(names, ['x.txt'], '目录里应只剩目标文件');
    assert.equal(await stat(target).then((s) => s.size), 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('info.json：名称、版本、作者、简介、主页都读出来，且压过 .mod 里的旧值', async () => {
  const { root, mods } = await makeFakeGame();
  try {
    // NumericUI 的 .mod 里写的是 1.9.3 / Wobin，info.json 才是作者维护的最新值
    await writeFile(
      join(mods, 'NumericUI', 'info.json'),
      JSON.stringify({
        name: 'Numeric UI',
        description: 'Adds numbers to your HUD.\n\n包括队友生命、韧性、弹药。',
        version: '26.12.09.1',
        author: 'raindish & LucLeto',
        homepage: 'https://www.nexusmods.com/warhammer40kdarktide/mods/14',
        source: 'https://github.com/danreeves/darktide-mods',
      }),
      'utf8',
    );

    const list = await scanMods(mods, { order: new Map() });
    const numeric = list.find((m) => m.folder === 'NumericUI');
    assert.equal(numeric?.name, 'Numeric UI');
    assert.equal(numeric?.version, '26.12.09.1', 'info.json 的版本应覆盖 .mod');
    assert.equal(numeric?.author, 'raindish & LucLeto');
    assert.equal(numeric?.homepage, 'https://www.nexusmods.com/warhammer40kdarktide/mods/14');
    // 简介里的换行压缩成一行，界面按段落展示
    assert.equal(numeric?.description, 'Adds numbers to your HUD. 包括队友生命、韧性、弹药。');

    // 没有 info.json 的模组不能因此少字段
    const hud = list.find((m) => m.folder === 'custom_hud');
    assert.equal(hud?.description, null);
    assert.equal(hud?.homepage, null);
    assert.equal(hud?.version, '3.1.0', '没有 info.json 时仍然回落到 .mod');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('info.json：坏 JSON、字段类型不对、陌生协议都不让界面崩', async () => {
  const { root, mods } = await makeFakeGame();
  try {
    // 1) 坏 JSON：当作没写
    await writeFile(join(mods, 'dmf', 'info.json'), '{ "name": "oops"', 'utf8');
    assert.equal((await readModInfo(join(mods, 'dmf'))).name, null);

    // 2) 字段类型不对：对象、数组、数字一律忽略
    await writeFile(join(mods, 'NumericUI', 'info.json'), JSON.stringify({ name: { a: 1 }, author: [1, 2], version: 42, homepage: true }), 'utf8');
    const numericInfo = await readModInfo(join(mods, 'NumericUI'));
    assert.equal(numericInfo.name, null);
    assert.equal(numericInfo.author, null);
    assert.equal(numericInfo.version, null);
    assert.equal(numericInfo.homepage, null);

    // 3) 非 http/https 的 homepage 不能拿去 openExternal，否则等于执行任意协议
    assert.equal(homepageOf('javascript:alert(1)'), null);
    assert.equal(homepageOf('file:///C:/Windows/system32/calc.exe'), null);
    assert.equal(homepageOf('https://www.nexusmods.com/warhammer40kdarktide/mods/14'), 'https://www.nexusmods.com/warhammer40kdarktide/mods/14');
    assert.equal(parseModInfo(null).homepage, null);
    assert.equal(parseModInfo('nope').description, null);

    // 4) 超大文件按不存在处理，别把怪文件整块读进内存
    await writeFile(join(mods, 'custom_hud', 'info.json'), 'x'.repeat(70 * 1024), 'utf8');
    assert.equal((await readModInfo(join(mods, 'custom_hud'))).name, null);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('目录名校验：中文、空格、点号照常用，路径分隔符和 .. 一律拒', () => {
  for (const ok of ['true_level', 'MiddleEarthWeapons', '暗潮 中文模组', 'v1.2.3', 'A B-C']) {
    assert.equal(isSafeFolderName(ok), true, `${ok} 应该放行`);
  }
  for (const bad of ['', '  ', '.', '..', '../etc', 'a/b', 'a\\b', 'C:', 'na*me', 'x\u0000y', 'y'.repeat(121)]) {
    assert.equal(isSafeFolderName(bad), false, `${JSON.stringify(bad)} 应该拒绝`);
  }
});