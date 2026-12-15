/**
 * Windows 路径防线单测。
 *
 * 这里不碰磁盘：所有规则都是纯字符串判断，跑得快，也不会因为 CI 机器
 * 没装 Windows 而结果不同（大小写、保留名这些规则本身就是 Win32 的语义）。
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkRelativePath,
  hasBadTrailing,
  hasIllegalChars,
  isInsideDir,
  isReservedDeviceName,
  isSafeModFolderName,
  normalizeSlashes,
  resolveInside,
  sanitizeSegment,
  MAX_RELATIVE_LEN,
} from '../core/pathGuard.ts';

test('相对路径：正常模组结构全部放行', () => {
  for (const p of [
    'AccurateCurioNames/AccurateCurioNames.mod',
    'Foo/scripts/mods/Foo/foo.lua',
    'readme.md',
    '.gitignore',
    'Foo/data/中文名.txt',
  ]) {
    assert.equal(checkRelativePath(p).ok, true, p);
  }
});

test('相对路径：穿越与绝对路径一律拒绝', () => {
  const bad = [
    '../escape.txt',
    'Foo/../../escape.txt',
    '/etc/passwd',
    '\\\\server\\share\\x',
    'C:\\Windows\\System32\\evil.dll',
    'c:/windows/evil.dll',
    'Foo//bar',
  ];
  for (const p of bad) {
    assert.equal(checkRelativePath(p).ok, false, p);
  }
});

test('相对路径：开头的 ./ 会被规范化掉，不算逃逸', () => {
  // 有些打包工具会写 `./Foo/x.mod`，落盘时等价于 `Foo/x.mod`，不该误伤
  assert.equal(checkRelativePath('./Foo/x.txt').ok, true);
  assert.equal(checkRelativePath('.\\Foo\\x.txt').ok, true);
});

test('相对路径：Windows 保留设备名拒绝（带扩展名也算）', () => {
  assert.equal(isReservedDeviceName('CON'), true);
  assert.equal(isReservedDeviceName('con.txt'), true);
  assert.equal(isReservedDeviceName('LPT9.mod'), true);
  assert.equal(isReservedDeviceName('Console'), false);
  assert.equal(checkRelativePath('Foo/CON/x.mod').ok, false);
  assert.equal(checkRelativePath('NUL').ok, false);
});

test('相对路径：尾随空格与尾随点拒绝（Windows 会静默吃掉，等于同名覆盖）', () => {
  assert.equal(hasBadTrailing('Foo '), true);
  assert.equal(hasBadTrailing('Foo.'), true);
  assert.equal(hasBadTrailing('Foo'), false);
  assert.equal(checkRelativePath('Foo /x.mod').ok, false);
  assert.equal(checkRelativePath('Foo./x.mod').ok, false);
});

test('相对路径：非法字符与超长路径拒绝', () => {
  assert.equal(hasIllegalChars('a<b'), true);
  assert.equal(hasIllegalChars('a:b'), true);
  assert.equal(hasIllegalChars('a|b'), true);
  assert.equal(checkRelativePath('Foo/a:b/x.mod').ok, false);

  const long = `${'a'.repeat(130)}/x.mod`;
  assert.equal(checkRelativePath(long).ok, false);
  const deep = `${Array.from({ length: 30 }, (_, i) => `d${i}`).join('/')}/x.mod`;
  assert.equal(checkRelativePath(deep).ok, false);
  assert.ok(MAX_RELATIVE_LEN > 100);
});

test('目录名：单段约束，不允许分隔符', () => {
  assert.equal(isSafeModFolderName('AccurateCurioNames').ok, true);
  assert.equal(isSafeModFolderName('').ok, false);
  assert.equal(isSafeModFolderName('.').ok, false);
  assert.equal(isSafeModFolderName('..').ok, false);
  assert.equal(isSafeModFolderName('a/b').ok, false);
  assert.equal(isSafeModFolderName('a\\b').ok, false);
  assert.equal(isSafeModFolderName('MOD').ok, true);
});

test('目录边界：大小写不敏感，且自身不算「在里面」', () => {
  const base = 'D:\\Games\\Darktide\\mods';
  assert.equal(isInsideDir(base, 'D:\\Games\\Darktide\\mods\\Foo'), true);
  assert.equal(isInsideDir(base, 'd:\\games\\darktide\\MODS\\foo\\a.lua'), true);
  assert.equal(isInsideDir(base, 'D:\\Games\\Darktide\\mods'), false);
  assert.equal(isInsideDir(base, 'D:\\Games\\Darktide\\mods-evil\\foo'), false);
  assert.equal(isInsideDir(base, 'D:\\Games\\Darktide\\modscopy\\foo'), false);
  assert.equal(isInsideDir(base, 'D:\\Windows\\System32'), false);
});

test('resolveInside：合法拼接、非法返回 null', () => {
  const base = 'D:\\Games\\Darktide\\mods';
  assert.equal(resolveInside(base, 'Foo/Foo.mod'), 'D:/Games/Darktide/mods/Foo/Foo.mod');
  assert.equal(resolveInside(base, '../evil.mod'), null);
  assert.equal(resolveInside(base, 'C:/x.mod'), null);
});

test('sanitizeSegment：修正而不是拒绝，但保留名要改写', () => {
  assert.equal(sanitizeSegment('../../evil.zip', 'fallback.zip'), 'evil.zip');
  assert.equal(sanitizeSegment('a<b>c?.zip', 'fallback.zip'), 'a_b_c_.zip');
  assert.equal(sanitizeSegment('CON.zip', 'fallback.zip'), '_CON.zip');
  assert.equal(sanitizeSegment('name. ', 'fallback.zip'), 'name');
  assert.equal(sanitizeSegment('   ', 'fallback.zip'), 'fallback.zip');
  assert.equal(sanitizeSegment('', 'fallback.zip'), 'fallback.zip');
  // 超长名截断后仍保留 .zip 后缀
  const long = sanitizeSegment(`${'x'.repeat(200)}.zip`, 'fallback.zip');
  assert.ok(long.length <= 120);
  assert.ok(long.endsWith('.zip'));
});

test('normalizeSlashes：反斜杠统一，去掉开头的 ./', () => {
  assert.equal(normalizeSlashes('.\\Foo\\bar'), 'Foo/bar');
  assert.equal(normalizeSlashes('./Foo/bar'), 'Foo/bar');
  assert.equal(normalizeSlashes('Foo\\bar'), 'Foo/bar');
});