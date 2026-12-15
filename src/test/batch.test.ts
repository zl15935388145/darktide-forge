import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { installMany } from '../core/install.ts';
import { parseLoadOrder, listMods } from '../core/loadOrder.ts';

async function makeSandbox() {
  const root = await mkdtemp(join(tmpdir(), 'forge-many-'));
  const modsDir = join(root, 'mods');
  const trashDir = join(root, 'trash');
  const dl = join(root, 'downloads');
  await mkdir(modsDir, { recursive: true });
  await mkdir(dl, { recursive: true });
  const orderFile = join(modsDir, 'mod_load_order.txt');
  return { root, modsDir, trashDir, dl, orderFile };
}

async function writeZip(dir: string, name: string, files: Record<string, string>): Promise<string> {
  const entries: Record<string, Uint8Array> = {};
  for (const [path, content] of Object.entries(files)) entries[path] = strToU8(content);
  const target = join(dir, name);
  await writeFile(target, zipSync(entries));
  return target;
}

test('批量安装：多个包全部装上，并各自登记到顺序文件', async () => {
  const { root, modsDir, trashDir, dl, orderFile } = await makeSandbox();
  try {
    const a = await writeZip(dl, 'Alpha.zip', { 'Alpha/Alpha.mod': 'return { name = "Alpha" }', 'Alpha/a.lua': 'a' });
    const b = await writeZip(dl, 'Beta.zip', { 'Beta/Beta.mod': 'return { name = "Beta" }' });
    await writeFile(orderFile, 'dmf\r\n', 'utf8');

    const results = await installMany([a, b], { modsDir, trashDir, orderFile, addToOrder: true });
    assert.equal(results.length, 2);
    assert.deepEqual(results.map((r) => r.ok), [true, true]);
    assert.deepEqual(results.map((r) => r.written), [2, 1]);
    assert.deepEqual(results.map((r) => r.ordered), [true, true]);

    const mods = listMods(parseLoadOrder(await readFile(orderFile, 'utf8')));
    assert.deepEqual(mods.map((m) => m.name), ['dmf', 'Alpha', 'Beta']);
    const text = await readFile(orderFile, 'utf8');
    assert.ok(text.includes('\r\n'), '顺序文件原有的 CRLF 要保留');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('批量安装：中间的包坏了，后面的照装，失败原因逐条记录', async () => {
  const { root, modsDir, trashDir, dl, orderFile } = await makeSandbox();
  try {
    const good1 = await writeZip(dl, 'One.zip', { 'One/One.mod': 'x' });
    const broken = await writeZip(dl, 'Evil.zip', { '../escape.txt': 'bad', 'Evil/Evil.mod': 'x' });
    const good2 = await writeZip(dl, 'Two.zip', { 'Two/Two.mod': 'x' });

    const results = await installMany([good1, broken, good2], { modsDir, trashDir, orderFile, addToOrder: true });

    assert.deepEqual(results.map((r) => r.ok), [true, false, true]);
    assert.match(results[1].error ?? '', /非.*法|非法|路径/);
    const mods = listMods(parseLoadOrder(await readFile(orderFile, 'utf8')));
    assert.deepEqual(mods.map((m) => m.name), ['One', 'Two'], '失败的包不能进顺序文件');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('批量安装：文件不存在时只失败这一条，不影响后面的包', async () => {
  const { root, modsDir, trashDir, dl, orderFile } = await makeSandbox();
  try {
    const good = await writeZip(dl, 'Real.zip', { 'Real/Real.mod': 'x' });
    const missing = join(dl, 'Ghost.zip');

    const results = await installMany([missing, good], { modsDir, trashDir, orderFile, addToOrder: false });
    assert.equal(results[0].ok, false);
    assert.match(results[0].error ?? '', /不存在/);
    assert.equal(results[1].ok, true);
    assert.equal(results[1].ordered, false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('批量安装：同一模组的两个版本依次安装，后者覆盖前者且旧目录进回收站', async () => {
  const { root, modsDir, trashDir, dl, orderFile } = await makeSandbox();
  try {
    const v1 = await writeZip(dl, 'Mod-1.0.zip', { 'Mod/Mod.mod': 'return { version = "1.0" }' });
    const v2 = await writeZip(dl, 'Mod-2.0.zip', { 'Mod/Mod.mod': 'return { version = "2.0" }' });

    const results = await installMany([v1, v2], { modsDir, trashDir, orderFile, addToOrder: true });
    assert.deepEqual(results.map((r) => r.ok), [true, true]);
    assert.ok(results[1].backupPath, '第二次安装应把第一次的目录移进回收站');

    const content = await readFile(join(modsDir, 'Mod', 'Mod.mod'), 'utf8');
    assert.match(content, /2\.0/);
    const mods = listMods(parseLoadOrder(await readFile(orderFile, 'utf8')));
    assert.deepEqual(mods.map((m) => m.name), ['Mod'], '同一个目录不能登记两次');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});