import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findSevenZip, listWith7z } from '../core/sevenZip.ts';
import { writeModPack } from '../core/packWriter.ts';

/**
 * 造一个和真实 mods 目录同形状的沙箱：两个模组目录 + 一个顺序文件。
 * 打包结果用 7za 自己列一遍来验，等于「用户拿到包后用别的解压软件看到的样子」。
 */
async function makeSandbox() {
  const root = await mkdtemp(join(tmpdir(), 'forge-pack-test-'));
  const modsDir = join(root, 'mods');
  await mkdir(join(modsDir, 'Alpha', 'scripts'), { recursive: true });
  await mkdir(join(modsDir, 'Beta'), { recursive: true });
  await writeFile(join(modsDir, 'Alpha', 'Alpha.mod'), 'return { name = "Alpha" }\n', 'utf8');
  await writeFile(join(modsDir, 'Alpha', 'scripts', 'a.lua'), 'print(1)\n', 'utf8');
  await writeFile(join(modsDir, 'Beta', 'Beta.mod'), 'return { name = "Beta" }\n', 'utf8');
  const orderFile = join(modsDir, 'mod_load_order.txt');
  await writeFile(orderFile, 'Alpha\r\nBeta\r\n', 'utf8');
  return { root, modsDir, orderFile, target: join(root, 'pack.zip') };
}

function baseOptions(sandbox: Awaited<ReturnType<typeof makeSandbox>>, over: Record<string, unknown> = {}) {
  return {
    modsDir: sandbox.modsDir,
    orderFile: sandbox.orderFile,
    folders: ['Alpha', 'Beta'],
    includeFiles: true,
    manifest: '{"tool":"darktide-forge"}\n',
    readme: '说明 / readme\n',
    target: sandbox.target,
    sevenZipExe: findSevenZip('zip')?.exe ?? null,
    estimatedBytes: 1024,
    ...over,
  };
}

test('整合包：带文件时，两个模组、顺序文件、清单、说明都在包里', async () => {
  const sandbox = await makeSandbox();
  try {
    const result = await writeModPack(baseOptions(sandbox));
    assert.equal(result.ok, true, result.ok ? '' : result.message);
    assert.ok(result.ok && result.bytes > 0);

    const tool = findSevenZip('zip');
    assert.ok(tool, '测试机要有可用的 7-Zip 才能列包');
    const listed = await listWith7z(tool, sandbox.target);
    assert.equal(listed.ok, true);
    const entries = listed.ok ? listed.entries.filter((e) => !e.isDir).map((e) => e.path) : [];

    assert.ok(entries.includes('mods/Alpha/Alpha.mod'), `实际条目：${entries.join(' | ')}`);
    assert.ok(entries.includes('mods/Alpha/scripts/a.lua'));
    assert.ok(entries.includes('mods/Beta/Beta.mod'));
    assert.ok(entries.includes('mods/mod_load_order.txt'));
    assert.ok(entries.includes('manifest.json'));
    assert.ok(entries.includes('README.txt'));
  } finally {
    await rm(sandbox.root, { recursive: true, force: true });
  }
});

test('整合包：不含文件时只剩清单、说明与加载顺序', async () => {
  const sandbox = await makeSandbox();
  try {
    const result = await writeModPack(baseOptions(sandbox, { includeFiles: false }));
    assert.equal(result.ok, true, result.ok ? '' : result.message);

    const tool = findSevenZip('zip');
    assert.ok(tool);
    const listed = await listWith7z(tool, sandbox.target);
    assert.equal(listed.ok, true);
    const entries = listed.ok ? listed.entries.filter((e) => !e.isDir).map((e) => e.path) : [];

    assert.deepEqual(entries.sort(), ['README.txt', 'manifest.json', 'mods/mod_load_order.txt']);
  } finally {
    await rm(sandbox.root, { recursive: true, force: true });
  }
});

test('整合包：没有 7-Zip 时走 fflate 兜底，结构一致', async () => {
  const sandbox = await makeSandbox();
  try {
    const result = await writeModPack(baseOptions(sandbox, { sevenZipExe: null }));
    assert.equal(result.ok, true, result.ok ? '' : result.message);

    const tool = findSevenZip('zip');
    assert.ok(tool);
    const listed = await listWith7z(tool, sandbox.target);
    assert.equal(listed.ok, true);
    const entries = listed.ok ? listed.entries.filter((e) => !e.isDir).map((e) => e.path) : [];
    assert.ok(entries.includes('mods/Alpha/Alpha.mod'), `实际条目：${entries.join(' | ')}`);
    assert.ok(entries.includes('mods/Beta/Beta.mod'));
    assert.ok(entries.includes('manifest.json'));
  } finally {
    await rm(sandbox.root, { recursive: true, force: true });
  }
});

test('整合包：兜底模式超过内存上限时直接拒绝，且不留下半个文件', async () => {
  const sandbox = await makeSandbox();
  try {
    const result = await writeModPack(
      baseOptions(sandbox, { sevenZipExe: null, estimatedBytes: 900 * 1024 * 1024, memoryLimit: 512 * 1024 * 1024 }),
    );
    assert.equal(result.ok, false);
    assert.ok(!result.ok && result.message.includes('内存上限'));
    assert.equal(existsSync(sandbox.target), false, '拒绝时不该留下 zip');
  } finally {
    await rm(sandbox.root, { recursive: true, force: true });
  }
});