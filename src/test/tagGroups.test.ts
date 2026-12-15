import assert from 'node:assert/strict';
import test from 'node:test';
import {
  countTags,
  indexTagName,
  mergeTagGroups,
  normalizeTagName,
  removeTagEverywhere,
  renameTagEverywhere,
} from '../core/tagGroups.ts';

test('分类名清洗：折叠空白、去首尾、超长截断', () => {
  assert.equal(normalizeTagName('  UI  增强  '), 'UI 增强');
  assert.equal(normalizeTagName(''), '');
  assert.equal(normalizeTagName(null), '');
  assert.equal(normalizeTagName(123), '');
  assert.equal(normalizeTagName('x'.repeat(40)).length, 20);
});

test('找同名分类忽略大小写', () => {
  assert.equal(indexTagName(['UI', '玩法'], 'ui'), 0);
  assert.equal(indexTagName(['UI', '玩法'], '玩法'), 1);
  assert.equal(indexTagName(['UI'], '画面'), -1);
});

test('清单合并：已登记的保持原顺序，缺的按出现顺序补在后面', () => {
  assert.deepEqual(mergeTagGroups(['玩法', 'UI'], ['UI', '画面', '玩法', '性能']), [
    '玩法',
    'UI',
    '画面',
    '性能',
  ]);
});

test('清单合并：忽略大小写重复项，丢掉空白名', () => {
  assert.deepEqual(mergeTagGroups(['ui'], ['UI', '  ', 'Ui 增强']), ['ui', 'Ui 增强']);
});

test('清单合并：没有已登记项时按使用顺序生成', () => {
  assert.deepEqual(mergeTagGroups([], ['汉化', '玩法']), ['汉化', '玩法']);
});

test('使用数统计：同名不同大小写算一类', () => {
  const counts = countTags({
    a: ['UI', '玩法'],
    b: ['ui'],
    c: ['玩法', '玩法'],
  });
  assert.equal(counts['UI'], 2);
  assert.equal(counts['玩法'], 2);
  assert.equal(Object.keys(counts).length, 2);
});

test('改名：清单和所有模组一起换，目标名已存在则合并', () => {
  const map = { a: ['UI', '玩法'], b: ['ui'] };
  const out = renameTagEverywhere(map, ['UI', '玩法'], 'UI', '界面');
  assert.deepEqual(out.groups, ['界面', '玩法']);
  assert.deepEqual(out.map, { a: ['界面', '玩法'], b: ['界面'] });

  const merged = renameTagEverywhere({ a: ['UI', '画面'] }, ['UI', '画面'], 'UI', '画面');
  assert.deepEqual(merged.groups, ['画面']);
  assert.deepEqual(merged.map, { a: ['画面'] });
});

test('改名：目标名不在清单里时补到末尾', () => {
  const out = renameTagEverywhere({}, ['UI'], 'UI', '  界面  ');
  assert.deepEqual(out.groups, ['界面']);
});

test('改名：空名字不改动任何东西', () => {
  const map = { a: ['UI'] };
  const out = renameTagEverywhere(map, ['UI'], 'UI', '   ');
  assert.deepEqual(out.map, { a: ['UI'] });
  assert.deepEqual(out.groups, ['UI']);
});

test('删除分类：清单与所有模组一起摘掉，其他分类保留', () => {
  const map = { a: ['UI', '玩法'], b: ['ui'], c: ['画面'] };
  const out = removeTagEverywhere(map, ['UI', '玩法', '画面'], 'ui');
  assert.deepEqual(out.groups, ['玩法', '画面']);
  assert.deepEqual(out.map, { a: ['玩法'], c: ['画面'] });
});

test('删除分类：摘空了的模组整条键删掉，不留空数组', () => {
  const out = removeTagEverywhere({ a: ['UI'] }, ['UI'], 'UI');
  assert.deepEqual(out.map, {});
  assert.deepEqual(out.groups, []);
});