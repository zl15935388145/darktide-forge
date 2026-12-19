import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { invalidateScanCache, scanMods } from '../core/scanMods.ts';

async function makeTempMods(): Promise<{ root: string; mods: string; modDir: string }> {
  const root = await mkdtemp(join(tmpdir(), 'forge-scancache-'));
  const mods = join(root, 'mods');
  const modDir = join(mods, 'TestMod');
  await mkdir(join(modDir, 'scripts'), { recursive: true });
  await writeFile(join(modDir, 'TestMod.mod'), 'return { name = "Test Mod", version = "1.0.0" }', 'utf8');
  await writeFile(join(modDir, 'data.bin'), Buffer.alloc(100));
  await writeFile(join(modDir, 'scripts', 'run.lua'), 'print("v1")', 'utf8');
  return { root, mods, modDir };
}

test('scanMods 缓存：命中时仍套用最新的启用状态与顺序位次', async () => {
  const { root, mods, modDir } = await makeTempMods();
  try {
    invalidateScanCache();
    const orderA = new Map([['testmod', { enabled: true, index: 0 }]]);
    const first = await scanMods(mods, { order: orderA });
    assert.equal(first[0].enabled, true);
    assert.equal(first[0].orderIndex, 1);

    const second = await scanMods(mods, { order: new Map() });
    assert.equal(second[0].enabled, false, '缓存结果必须重新套用新的启用状态');
    assert.equal(second[0].orderIndex, null);
    assert.equal(second[0].version, '1.0.0');

    // 改动 .mod 内容（长度也变了，避免同毫秒 mtime 看起来没变）
    await writeFile(join(modDir, 'TestMod.mod'), 'return { name = "Test Mod", version = "2.0.1-beta" }', 'utf8');
    const third = await scanMods(mods, { order: new Map() });
    assert.equal(third[0].version, '2.0.1-beta', '.mod 变更后不能用旧缓存');
  } finally {
    invalidateScanCache();
    await rm(root, { recursive: true, force: true });
  }
});

test('scanMods 缓存：显式失效后能感知子目录文件变化，顶层目录 mtime 不变也能刷新', async () => {
  const { root, mods, modDir } = await makeTempMods();
  try {
    invalidateScanCache();
    const before = await scanMods(mods, { order: new Map() });
    const oldBytes = before[0].bytes;
    const oldCount = before[0].fileCount;

    // 只改 scripts 里的文件，并伪造顶层目录 mtime 与原值一致，模拟 Windows 上顶层目录 mtime 不动的情况
    const { stat } = await import('node:fs/promises');
    const dirStatBefore = await stat(modDir);
    await writeFile(join(modDir, 'scripts', 'run.lua'), 'x'.repeat(4096), 'utf8');
    await utimes(modDir, dirStatBefore.atime, dirStatBefore.mtime);

    invalidateScanCache(modDir);
    const after = await scanMods(mods, { order: new Map() });
    assert.ok(after[0].bytes > oldBytes, '失效缓存后应重新统计内部文件大小');
    assert.equal(after[0].fileCount, oldCount);
  } finally {
    invalidateScanCache();
    await rm(root, { recursive: true, force: true });
  }
});

test('scanMods 缓存：顶层新增文件会被检测到', async () => {
  const { root, mods, modDir } = await makeTempMods();
  try {
    invalidateScanCache();
    const before = await scanMods(mods, { order: new Map() });
    await writeFile(join(modDir, 'extra.bin'), Buffer.alloc(512));
    // 显式推一下目录 mtime，规避文件系统时间戳粒度导致的偶发相同
    const future = new Date(Date.now() + 2000);
    await utimes(modDir, future, future);

    const after = await scanMods(mods, { order: new Map() });
    assert.equal(after[0].fileCount, before[0].fileCount + 1);
    assert.ok(after[0].bytes >= before[0].bytes + 512);
  } finally {
    invalidateScanCache();
    await rm(root, { recursive: true, force: true });
  }
});