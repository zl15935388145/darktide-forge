import assert from 'node:assert/strict';
import test from 'node:test';
import { applyOverride, isEmptyOverride, normalizeOverride } from '../core/overrides.ts';
import type { InstalledMod } from '../core/types.ts';

const base: InstalledMod = {
  folder: 'dmf',
  path: 'D:/mods/dmf',
  name: 'dmf',
  version: null,
  author: null,
  description: null,
  homepage: null,
  hasModFile: true,
  fileCount: 42,
  bytes: 437000,
  enabled: false,
  orderIndex: null,
  requires: [],
  loadAfter: [],
  loadBefore: [],
};

test('覆盖校验：只留非空字段，去首尾空白', () => {
  const o = normalizeOverride({ name: '  DMF 框架 ', version: '26.10.22', author: '   ', description: null });
  assert.deepEqual(o, { name: 'DMF 框架', version: '26.10.22' });
});

test('覆盖校验：换行与控制字符被压成空格（这些字段是单行展示的）', () => {
  const o = normalizeOverride({ name: 'a\nb\tc', version: '1\u00002' });
  assert.equal(o.name, 'a b c');
  assert.equal(o.version, '1 2');
});

test('覆盖校验：超长按字段上限截断', () => {
  const long = 'x'.repeat(3000);
  const o = normalizeOverride({ name: long, version: long, author: long, description: long });
  assert.equal(o.name?.length, 120);
  assert.equal(o.version?.length, 40);
  assert.equal(o.author?.length, 120);
  assert.equal(o.description?.length, 2000);
});

test('覆盖校验：认不出的字段与非对象输入都丢掉', () => {
  assert.deepEqual(normalizeOverride({ path: '/etc/passwd', folder: 'x', bytes: 1 }), {});
  assert.deepEqual(normalizeOverride(null), {});
  assert.deepEqual(normalizeOverride('不是对象'), {});
});

test('空覆盖判定：全空、null、只有空白都算空', () => {
  assert.equal(isEmptyOverride({}), true);
  assert.equal(isEmptyOverride(null), true);
  assert.equal(isEmptyOverride({ name: '   ' }), true);
  assert.equal(isEmptyOverride({ version: '1.0' }), false);
});

test('套用覆盖：只替换填了的字段，并记下哪些是手填的', () => {
  const mod = applyOverride(base, { name: 'DMF 框架', version: '26.10.22' });
  assert.equal(mod.name, 'DMF 框架');
  assert.equal(mod.version, '26.10.22');
  assert.equal(mod.author, null); // 没填的保持作者原值（这里本来就没有）
  assert.deepEqual(mod.overridden, ['name', 'version']);
  // 不碰磁盘事实
  assert.equal(mod.folder, 'dmf');
  assert.equal(mod.bytes, 437000);
  assert.equal(mod.fileCount, 42);
});

test('套用覆盖：没有覆盖时返回原样，改动不污染源对象', () => {
  const mod = applyOverride(base, null);
  assert.equal(mod.name, 'dmf');
  assert.deepEqual(mod.overridden, []);
  assert.equal(base.name, 'dmf');
});