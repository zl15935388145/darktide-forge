/**
 * Darktide Mod Loader 的安装：落点、保留顺序文件、覆盖前备份。
 *
 * 这一组钉的是「装错地方」和「覆盖掉用户的模组列表」两件真实会出事的情况，
 * 不测 DML 包内容本身对不对。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detectModLoader, installModLoader } from '../core/modLoader.ts';
import { planFromEntries } from '../core/zipPlan.ts';

const enc = (s: string): Uint8Array => new TextEncoder().encode(s);

function dmlEntries(overrides: Record<string, string> = {}): Record<string, Uint8Array> {
  const files: Record<string, string> = {
    'binaries/mod_loader': 'loader-binary-v1',
    'tools/dtkit.exe': 'tool',
    'mods/mod_load_order.txt': 'base\ndmf\n',
    'toggle_darktide_mods.bat': '@echo off',
    'readme.txt': 'readme',
  };
  return Object.fromEntries(Object.entries({ ...files, ...overrides }).map(([k, v]) => [k, enc(v)]));
}

async function makeDirs(): Promise<{ root: string; game: string; trash: string }> {
  const root = await mkdtemp(join(tmpdir(), 'dtf-loader-'));
  const game = join(root, 'game');
  const trash = join(root, 'trash');
  await mkdir(game, { recursive: true });
  await mkdir(trash, { recursive: true });
  return { root, game, trash };
}

test('认得出 Mod Loader，不会把普通模组当成加载器', () => {
  const loader = dmlEntries();
  const plan = planFromEntries(loader, 'Darktide Mod Loader-19-2-4.zip');
  assert.equal(detectModLoader(plan.files).isLoader, true);

  const mod = planFromEntries({ 'Foo/Foo.mod': enc('return {}'), 'Foo/scripts/a.lua': enc('x') }, 'Foo.zip');
  assert.equal(detectModLoader(mod.files).isLoader, false);
});

test('落到游戏根目录，不动用户在用的 mod_load_order.txt', async () => {
  const { root, game, trash } = await makeDirs();
  try {
    // 用户自己排好的顺序：bundles 一行，装 DML 不能冲掉
    await mkdir(join(game, 'mods'), { recursive: true });
    await writeFile(join(game, 'mods', 'mod_load_order.txt'), 'dmf\nmy_mod\n', 'utf8');

    const entries = dmlEntries();
    const plan = planFromEntries(entries, 'Darktide Mod Loader-19-2-4.zip');
    const out = await installModLoader(entries, plan, { gameDir: game, trashDir: trash });

    assert.equal(out.ok, true);
    assert.equal(out.keptOrderFile, true);
    assert.equal(await readFile(join(game, 'mods', 'mod_load_order.txt'), 'utf8'), 'dmf\nmy_mod\n');
    assert.equal(await readFile(join(game, 'binaries', 'mod_loader'), 'utf8'), 'loader-binary-v1');
    assert.equal(existsSync(join(game, 'toggle_darktide_mods.bat')), true);
    // 没有覆盖任何东西时不该凭空造一个备份目录
    assert.equal(out.backupDir, null);
    assert.equal(out.replaced, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('同一版重复安装只比较不写盘；换了版本先备份再覆盖', async () => {
  const { root, game, trash } = await makeDirs();
  try {
    const first = await installModLoader(dmlEntries(), planFromEntries(dmlEntries(), 'dml.zip'), {
      gameDir: game,
      trashDir: trash,
    });
    assert.equal(first.ok, true);
    assert.equal(first.written, 5);

    const again = await installModLoader(dmlEntries(), planFromEntries(dmlEntries(), 'dml.zip'), {
      gameDir: game,
      trashDir: trash,
    });
    // 第二次：4 个文件内容一样被跳过，第 5 个（顺序文件）因为已存在直接保留
    assert.equal(again.written, 0);
    assert.equal(again.same, 4);
    assert.equal(again.keptOrderFile, true);
    assert.equal(again.backupDir, null);

    // 更新版：只改了 loader 本体
    const v2 = dmlEntries({ 'binaries/mod_loader': 'loader-binary-v2' });
    const upd = await installModLoader(v2, planFromEntries(v2, 'dml.zip'), { gameDir: game, trashDir: trash });
    assert.equal(upd.ok, true);
    assert.equal(upd.replaced, 1);
    assert.equal(await readFile(join(game, 'binaries', 'mod_loader'), 'utf8'), 'loader-binary-v2');

    assert.ok(upd.backupDir);
    // 旧文件按原相对路径躺在备份目录里，随时能捞回来
    assert.equal(await readFile(join(upd.backupDir as string, 'binaries', 'mod_loader'), 'utf8'), 'loader-binary-v1');
    assert.deepEqual((await readdir(upd.backupDir as string)).sort(), ['binaries']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('包体检没过（路径穿越）就拒绝，一个文件都不写', async () => {
  const { root, game, trash } = await makeDirs();
  try {
    const bad = { 'binaries/mod_loader': enc('x'), '../evil.txt': enc('boom') };
    const plan = planFromEntries(bad, 'bad.zip');
    const out = await installModLoader(bad, plan, { gameDir: game, trashDir: trash });
    assert.equal(out.ok, false);
    assert.equal(existsSync(join(game, 'binaries')), false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});