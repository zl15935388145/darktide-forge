/**
 * 归档安全：恶意条目、资源限额、7z 列表解析。
 *
 * 这些用例存在的意义是「不合规的包必须在写盘前被拒」，
 * 所以断言重点不是错误文案，而是 ok=false + 条目被列入 unsafe。
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { strToU8 } from 'fflate';
import { planFromEntries } from '../core/zipPlan.ts';
import { ARCHIVE_LIMITS, checkEntryLimits } from '../core/archiveLimits.ts';
import { parseListOutput } from '../core/sevenZip.ts';
import { isSafeFolderName, installArchive } from '../core/install.ts';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function entries(map: Record<string, string>): Record<string, Uint8Array> {
  const out: Record<string, Uint8Array> = {};
  for (const [k, v] of Object.entries(map)) out[k] = strToU8(v);
  return out;
}

test('planFromEntries：正常模组包通过，结构判定不变', () => {
  const plan = planFromEntries(
    entries({
      'Foo/Foo.mod': 'return {}',
      'Foo/scripts/x.lua': 'x',
    }),
    'Foo.zip',
  );
  assert.equal(plan.ok, true);
  assert.equal(plan.modRoot, 'Foo');
  assert.equal(plan.hasModFile, true);
  assert.equal(plan.files.length, 2);
});

test('planFromEntries：路径穿越、绝对路径、盘符全部拦下', () => {
  for (const name of ['../escape.txt', '/etc/passwd', 'C:/Windows/x.dll']) {
    const plan = planFromEntries(entries({ 'Foo/Foo.mod': 'x', [name]: 'evil' }), 'Bad.zip');
    assert.equal(plan.ok, false, name);
    assert.ok(plan.unsafe.length >= 1, name);
    assert.ok(plan.warnings[0]?.includes('路径'), plan.warnings[0]);
  }
});

test('planFromEntries：Windows 保留名与尾随点也拦下', () => {
  const con = planFromEntries(entries({ 'Foo/Foo.mod': 'x', 'Foo/CON/x.lua': 'y' }), 'Con.zip');
  assert.equal(con.ok, false);
  assert.ok(con.unsafe.some((u) => u.includes('保留设备名')), con.unsafe.join('|'));

  const trailing = planFromEntries(entries({ 'Foo/Foo.mod': 'x', 'Foo/bar./x.lua': 'y' }), 'Dot.zip');
  assert.equal(trailing.ok, false);
});

test('planFromEntries：同一路径仅大小写不同视为冲突（Windows 会互相覆盖）', () => {
  const plan = planFromEntries(
    entries({
      'Foo/Foo.mod': 'x',
      'Foo/Data/a.txt': 'a',
      'FOO/data/A.txt': 'b',
    }),
    'Case.zip',
  );
  assert.equal(plan.ok, false);
  assert.ok(plan.unsafe.some((u) => u.includes('大小写')), plan.unsafe.join('|'));
});

test('planFromEntries：同一路径既是文件又是目录时拒绝', () => {
  const plan = planFromEntries(
    entries({
      'Foo/Foo.mod': 'x',
      'Foo/data': 'i am a file',
      'Foo/data/inner.txt': 'inner',
    }),
    'Conflict.zip',
  );
  assert.equal(plan.ok, false);
  assert.ok(plan.unsafe.some((u) => u.includes('文件') && u.includes('目录')), plan.unsafe.join('|'));
});

test('checkEntryLimits：条目数、单文件、总量、深度都有上限', () => {
  const normal = checkEntryLimits([{ path: 'Foo/a.lua', bytes: 1024 }]);
  assert.equal(normal.ok, true);

  const tooMany = checkEntryLimits(
    Array.from({ length: ARCHIVE_LIMITS.maxEntries + 1 }, (_, i) => ({ path: `Foo/${i}.lua`, bytes: 1 })),
  );
  assert.equal(tooMany.ok, false);
  assert.ok(tooMany.reason?.includes('条目过多'), tooMany.reason ?? '');

  const bigFile = checkEntryLimits([{ path: 'Foo/big.bin', bytes: ARCHIVE_LIMITS.maxSingleFileBytes + 1 }]);
  assert.equal(bigFile.ok, false);

  // 每个 250 MB（低于单文件 256 MB 上限），9 个合计 2.25 GB，超过总量 2 GB
  const bigTotal = checkEntryLimits(
    Array.from({ length: 9 }, (_, i) => ({ path: `Foo/${i}.bin`, bytes: 250 * 1024 * 1024 })),
  );
  assert.equal(bigTotal.ok, false);
  assert.ok(bigTotal.reason?.includes('总量'), bigTotal.reason ?? '');

  const deep = checkEntryLimits([
    { path: `${Array.from({ length: ARCHIVE_LIMITS.maxDepth + 1 }, (_, i) => `d${i}`).join('/')}/x.lua`, bytes: 1 },
  ]);
  assert.equal(deep.ok, false);
});

test('parseListOutput：解析 7z l -slt 的键值块', () => {
  const text = [
    'Path = Foo\\Foo.mod',
    'Size = 120',
    'Folder = -',
    '',
    'Path = Foo\\scripts',
    'Folder = +',
    '',
    'Path = Foo\\link.lua',
    'Symbolic Link = ..\\..\\outside.lua',
    'Size = 10',
    '',
  ].join('\n');
  const list = parseListOutput(text);
  assert.equal(list.length, 3);
  assert.equal(list[0].path, 'Foo/Foo.mod');
  assert.equal(list[0].bytes, 120);
  assert.equal(list[0].isDir, false);
  assert.equal(list[1].isDir, true);
  assert.equal(list[2].link, '..\\..\\outside.lua');
});

test('parseListOutput：空输出与残缺字段不抛异常', () => {
  assert.deepEqual(parseListOutput(''), []);
  assert.deepEqual(parseListOutput('garbage line without separator'), []);
  const partial = parseListOutput('Path = Foo\\a.lua\nSize = abc\n');
  assert.equal(partial.length, 1);
  assert.equal(partial[0].bytes, 0);
});

test('目录名校验：保留名与尾随点不再放行', () => {
  assert.equal(isSafeFolderName('AccurateCurioNames'), true);
  assert.equal(isSafeFolderName('CON'), false);
  assert.equal(isSafeFolderName('Foo.'), false);
  assert.equal(isSafeFolderName('Foo '), false);
  assert.equal(isSafeFolderName('../x'), false);
});

test('installArchive：体检不通过的包一个文件都不写', async () => {
  const root = await mkdtemp(join(tmpdir(), 'forge-safety-'));
  try {
    const modsDir = join(root, 'mods');
    const trashDir = join(root, 'trash');
    await mkdir(modsDir, { recursive: true });

    // 用 plan 阶段已被判死的包，即使硬调 installArchive 也不能落盘
    const plan = planFromEntries(entries({ 'Foo/Foo.mod': 'x', '../escape.txt': 'evil' }), 'Bad.zip');
    assert.equal(plan.ok, false);

    const outcome = await installArchive(new Uint8Array(), plan, { modsDir, trashDir, replace: true });
    assert.equal(outcome.ok, false);
    const { readdir } = await import('node:fs/promises');
    assert.deepEqual(await readdir(modsDir), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});