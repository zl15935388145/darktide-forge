import assert from 'node:assert/strict';
import test from 'node:test';
import { toSearchQuery } from '../core/searchQuery.ts';

/* ---------------- 搜索关键词清洗 ----------------
 * 依赖检查里出现的名字大多是「文件夹名」，直接丢进 N 网搜索框会零结果：
 * 下划线不是词边界，' + # & 括号会被引擎当语法。
 */

test('下划线换成空格', () => {
  const r = toSearchQuery('guarantee_ability_activation');
  assert.equal(r.keyword, 'guarantee ability activation');
  assert.equal(r.changed, true);
  assert.equal(r.raw, 'guarantee_ability_activation');
});

test('连字符也换成空格', () => {
  assert.equal(toSearchQuery('darktide-mod-framework').keyword, 'darktide mod framework');
  assert.equal(toSearchQuery('foo–bar').keyword, 'foo bar');
});

test("撇号、加号、井号、&、括号都被丢掉（QIangIQ's Taunts 这类）", () => {
  assert.equal(toSearchQuery("QIangIQ's Taunts").keyword, 'QIangIQs Taunts');
  assert.equal(toSearchQuery('A+B Mod').keyword, 'A B Mod');
  assert.equal(toSearchQuery('#1 HUD').keyword, '1 HUD');
  assert.equal(toSearchQuery('HUD & UI').keyword, 'HUD UI');
  assert.equal(toSearchQuery('Scope (Empty)').keyword, 'Scope Empty');
  assert.equal(toSearchQuery('[Core] DMF').keyword, 'Core DMF');
});

test('点号与版本号：只留字母数字', () => {
  assert.equal(toSearchQuery('M2.0 UI').keyword, 'M2 0 UI');
});

test('已经是正常名字时原样返回，且标记为未改动', () => {
  const r = toSearchQuery('Numeric UI');
  assert.equal(r.keyword, 'Numeric UI');
  assert.equal(r.changed, false);
});

test('多余空白压成一个，首尾去掉', () => {
  assert.equal(toSearchQuery('  Darktide   Mod   Framework ').keyword, 'Darktide Mod Framework');
  assert.equal(toSearchQuery('a__b').keyword, 'a b');
});

test('中文名不被动（\\p{L} 覆盖汉字）', () => {
  assert.equal(toSearchQuery('敌人血条').keyword, '敌人血条');
});

test('整串都是符号时退回原文，不能变成空关键词', () => {
  const r = toSearchQuery('+++');
  assert.equal(r.keyword, '+++');
  assert.equal(r.changed, false, '退回原文不算「洗过」，界面不该提示换了搜法');
});

test('空输入与超长输入', () => {
  assert.deepEqual(toSearchQuery(''), { keyword: '', raw: '', changed: false });
  assert.equal(toSearchQuery('   ').keyword, '');
  const long = 'a'.repeat(200);
  assert.equal(toSearchQuery(long).keyword.length, 80);
});