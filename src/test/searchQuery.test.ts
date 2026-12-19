import assert from 'node:assert/strict';
import test from 'node:test';
import { camelFallbackKeyword, camelFallbackKeywords, splitCamelWords, toSearchQuery } from '../core/searchQuery.ts';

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

/* ---------------- 驼峰拆词（issue #2 第 2 条） ----------------
 * 作者常把模组名写成驼峰（InventoryInspect），N 网按词匹配，整串丢进去是零结果。
 * 规则只做「补一次」：先按原样搜，零结果才用拆开的词重搜，唯一命中才自动关联。
 */

test('驼峰拆成两个词', () => {
  assert.equal(splitCamelWords('InventoryInspect'), 'Inventory Inspect');
  assert.equal(splitCamelWords('ShowMeNumbers'), 'Show Me Numbers');
  assert.equal(splitCamelWords('betterHUD'), 'better HUD');
});

test('连续大写缩写不被拆散，只在最后一个大写前断开', () => {
  assert.equal(splitCamelWords('DTKitPatch'), 'DT Kit Patch');
  assert.equal(splitCamelWords('UIOverhaul'), 'UI Overhaul');
});

test('数字与字母交界也算词边界', () => {
  assert.equal(splitCamelWords('Ammo2Weapons'), 'Ammo2 Weapons');
});

test('本来就有空格下划线的名字，拆完不变形', () => {
  assert.equal(splitCamelWords('Numeric UI'), 'Numeric UI');
  assert.equal(toSearchQuery('guarantee_ability_activation').keyword, 'guarantee ability activation');
});

test('备用关键词：只有真拆开了才返回，否则返回空串（表示不必重试）', () => {
  assert.equal(camelFallbackKeyword('InventoryInspect'), 'Inventory Inspect');
  // 已经有空格的名字拆不出新词，重试只会白花一次请求
  assert.equal(camelFallbackKeyword('Numeric UI'), '');
  assert.equal(camelFallbackKeyword('guarantee_ability_activation'), '');
  assert.equal(camelFallbackKeyword(''), '');
  assert.equal(camelFallbackKeyword('+++'), '');
});

test('备用关键词同样过一遍清洗（标点、超长都治）', () => {
  assert.equal(camelFallbackKeyword('CoolMod(v2)'), 'Cool Mod v2');
});

/* ---------------- 备用词候选列表（F Xlimiter 那种拆错的补丁） ----------------
 * `FXlimiter` 按「连续大写后接大写+小写」的规则会拆成 `F Xlimiter`，首词只有一个字母，
 * N 网上搜不到；正确读法是 `FX limiter`。所以给候选列表，按顺序试。
 */
test('备用词候选：常规拆法排在前面', () => {
  assert.deepEqual(camelFallbackKeywords('InventoryInspect'), ['Inventory Inspect']);
  assert.deepEqual(camelFallbackKeywords('DTKitPatch'), ['DT Kit Patch']);
});

test('备用词候选：首词单字母时补一个「缩写合起来」的读法', () => {
  assert.deepEqual(camelFallbackKeywords('FXlimiter'), ['F Xlimiter', 'FX limiter']);
  assert.deepEqual(camelFallbackKeywords('DPSMeter'), ['DPS Meter']);
});

test('备用词候选：拆不出新词就是空列表', () => {
  assert.deepEqual(camelFallbackKeywords('Numeric UI'), []);
  assert.deepEqual(camelFallbackKeywords(''), []);
  assert.deepEqual(camelFallbackKeywords('+++'), []);
});