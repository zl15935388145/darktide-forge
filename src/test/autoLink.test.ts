import assert from 'node:assert/strict';
import test from 'node:test';

import { decideAutoLink, searchNameFor } from '../core/autoLink.ts';

/* ---------------- 装完自动认领 N 网编号 ----------------
 * 判定规则是用户定的：搜出多个结果就留空，只有一个结果才把链接填进去。
 * 认错人的代价是「更新」时拿别人的包覆盖这个目录 —— 属于数据损坏，
 * 所以下面每一条都必须钉死，将来谁想放宽条件先得改这里。
 */

test('唯一结果就认领，带上编号和名字', () => {
  const d = decideAutoLink('guarantee ability activation', 1, [
    { modId: 351, name: 'Guarantee Ability Activation' },
  ]);
  assert.equal(d.outcome, 'linked');
  assert.deepEqual(d.link, { modId: 351, name: 'Guarantee Ability Activation' });
  assert.equal(d.total, 1);
});

test('搜到多个结果一律留空', () => {
  const d = decideAutoLink('healthbars', 3, [
    { modId: 1, name: 'Healthbars' },
    { modId: 2, name: 'Healthbars Plus' },
    { modId: 3, name: 'Old Healthbars' },
  ]);
  assert.equal(d.link, null);
  assert.equal(d.outcome, 'ambiguous');
  assert.equal(d.total, 3);
  assert.ok(d.reason.includes('3'), d.reason);
});

test('一条都搜不到：留空，且不算「多条」', () => {
  const d = decideAutoLink('zzz not exist', 0, []);
  assert.equal(d.link, null);
  assert.equal(d.outcome, 'empty');
});

test('totalCount 说 1 但本页没给出可用编号：宁可不认领', () => {
  assert.equal(decideAutoLink('x', 1, []).link, null);
  assert.equal(decideAutoLink('x', 1, [{ modId: 0, name: '坏数据' }]).link, null);
  assert.equal(decideAutoLink('x', 1, [{ modId: -5, name: '坏数据' }]).link, null);
});

test('totalCount 和本页条数不一致时以 totalCount 为准（分页只给了一页）', () => {
  // 本页只回了 1 条，但全站有 2 条：这是「多条」，必须留空
  const d = decideAutoLink('red weapons', 2, [{ modId: 9, name: 'Red Weapons At Home' }]);
  assert.equal(d.link, null);
  assert.equal(d.outcome, 'ambiguous');
});

test('没有搜索词就不搜（空串 / 纯空白）', () => {
  assert.equal(decideAutoLink('', 1, [{ modId: 1, name: 'a' }]).outcome, 'no-keyword');
  assert.equal(decideAutoLink('   ', 1, [{ modId: 1, name: 'a' }]).outcome, 'no-keyword');
});

test('搜索用哪个名字：有英文原名用原名，整串中文退回目录名', () => {
  assert.equal(
    searchNameFor({ name: 'Guarantee Ability Activation', folder: 'guarantee_ability_activation' }),
    'Guarantee Ability Activation',
  );
  assert.equal(searchNameFor({ name: '保证技能激活', folder: 'guarantee_ability_activation' }), 'guarantee_ability_activation');
  assert.equal(searchNameFor({ name: '', folder: 'hybrid_sprint' }), 'hybrid_sprint');
  // 中英混排仍有英文可搜，不用退回目录名
  assert.equal(searchNameFor({ name: 'MultiBind 多重绑定', folder: 'multibind' }), 'MultiBind 多重绑定');
});