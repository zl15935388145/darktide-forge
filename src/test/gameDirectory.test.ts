/**
 * 游戏目录判定：三种强特征各命中一次，再确认空目录会被拦下。
 * 这条逻辑直接决定「选错目录要不要问一句」，错判成 ok 就等于没做防护。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { looksLikeGameDir } from '../core/gameDirectory.ts';

async function fixture(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'dtf-gamedir-'));
}

test('有 binaries/Darktide.exe 就算游戏目录', async () => {
  const root = await fixture();
  try {
    await mkdir(join(root, 'binaries'), { recursive: true });
    await writeFile(join(root, 'binaries', 'Darktide.exe'), '');
    const result = await looksLikeGameDir(root);
    assert.equal(result.ok, true);
    assert.deepEqual(result.hits, ['binaries/Darktide.exe']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('只有 bundle/bundle_database.data 也算', async () => {
  const root = await fixture();
  try {
    await mkdir(join(root, 'bundle'), { recursive: true });
    await writeFile(join(root, 'bundle', 'bundle_database.data'), '');
    const result = await looksLikeGameDir(root);
    assert.equal(result.ok, true);
    assert.deepEqual(result.hits, ['bundle/bundle_database.data']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('launcher/Launcher.exe 单独命中', async () => {
  const root = await fixture();
  try {
    await mkdir(join(root, 'launcher'), { recursive: true });
    await writeFile(join(root, 'launcher', 'Launcher.exe'), '');
    const result = await looksLikeGameDir(root);
    assert.equal(result.ok, true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('空目录（或只有 mods）不算游戏目录', async () => {
  const root = await fixture();
  try {
    await mkdir(join(root, 'mods'), { recursive: true });
    const result = await looksLikeGameDir(root);
    assert.equal(result.ok, false);
    assert.deepEqual(result.hits, []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('同名目录但不是文件（binaries 只是个文件夹）不算', async () => {
  const root = await fixture();
  try {
    await mkdir(join(root, 'binaries', 'Darktide.exe'), { recursive: true });
    const result = await looksLikeGameDir(root);
    assert.equal(result.ok, false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});