import assert from 'node:assert/strict';
import test from 'node:test';
import { autoSortMods } from '../core/autoOrder.ts';
import type { SortNode } from '../core/autoOrder.ts';
import { moveModsBefore, reorderMods } from '../core/loadOrder.ts';

const node = (name: string, extra: Partial<SortNode> = {}): SortNode => ({
  name,
  requires: [],
  loadAfter: [],
  loadBefore: [],
  ...extra,
});

/* ---------------- 自动排序 ---------------- */

test('自动排序：没有依赖时原样不动', () => {
  const r = autoSortMods(['a', 'b', 'c'], [node('a'), node('b'), node('c')]);
  assert.ok(r.ok);
  assert.deepEqual(r.order, ['a', 'b', 'c']);
  assert.equal(r.moved.length, 0);
});

test('自动排序：require 反序时把依赖提前', () => {
  const r = autoSortMods(['a', 'b'], [node('a', { requires: ['b'] }), node('b')]);
  assert.ok(r.ok);
  assert.deepEqual(r.order, ['b', 'a']);
  assert.deepEqual(r.moved, [
    { name: 'b', from: 2, to: 1 },
    { name: 'a', from: 1, to: 2 },
  ]);
});

test('自动排序：load_after 与 require 同向；load_before 反向', () => {
  const after = autoSortMods(['a', 'b'], [node('a', { loadAfter: ['b'] }), node('b')]);
  assert.deepEqual(after.order, ['b', 'a']);

  const before = autoSortMods(['b', 'a'], [node('a', { loadBefore: ['b'] }), node('b')]);
  assert.ok(before.ok);
  assert.deepEqual(before.order, ['a', 'b']);
});

test('自动排序：链式依赖一路推到底（A 需要 B 需要 C）', () => {
  const r = autoSortMods(
    ['a', 'b', 'c'],
    [node('a', { requires: ['b'] }), node('b', { requires: ['c'] }), node('c')],
  );
  assert.ok(r.ok);
  assert.deepEqual(r.order, ['c', 'b', 'a']);
});

test('自动排序：没声明依赖的模组保持原有相对位置', () => {
  // x、y 无依赖夹在中间；只有 a 需要 c，c 应该只往前挪到 a 之前，x/y 顺序不变
  const r = autoSortMods(
    ['c', 'x', 'a', 'y'],
    [node('c'), node('x'), node('a', { requires: ['c'] }), node('y')],
  );
  assert.ok(r.ok);
  assert.deepEqual(r.order, ['c', 'x', 'a', 'y'], '本来就已经满足约束，一个都不该动');

  const r2 = autoSortMods(
    ['a', 'x', 'c', 'y'],
    [node('a', { requires: ['c'] }), node('x'), node('c'), node('y')],
  );
  assert.deepEqual(r2.order, ['x', 'c', 'a', 'y'], 'c 提到 a 前面，x 留在原地，y 不动');
});

test('自动排序：成环时整体放弃，不输出半对的顺序', () => {
  const r = autoSortMods(['a', 'b'], [node('a', { requires: ['b'] }), node('b', { requires: ['a'] })]);
  assert.equal(r.ok, false);
  assert.deepEqual(r.order, []);
  assert.deepEqual(r.cycles.sort(), ['a', 'b']);
  assert.equal(r.reason, '2 个模组互相依赖成环，需要人工决定顺序');
});

test('自动排序：三节点环也能识别，环外的模组不背锅', () => {
  const r = autoSortMods(
    ['a', 'b', 'c', 'z'],
    [node('a', { requires: ['b'] }), node('b', { requires: ['c'] }), node('c', { requires: ['a'] }), node('z')],
  );
  assert.equal(r.ok, false);
  assert.deepEqual(r.cycles.sort(), ['a', 'b', 'c']);
});

test('自动排序：大小写不敏感，依赖名和顺序文件名对得上就算数', () => {
  const r = autoSortMods(['AMD', 'nvd'], [node('AMD', { requires: ['NVD'] }), node('nvd')]);
  assert.ok(r.ok);
  assert.deepEqual(r.order, ['nvd', 'AMD']);
});

/* ---- 「不用动」要说清楚是哪一种，否则用户以为功能坏了 ---- */

test('自动排序：一条依赖都没声明时说「没有模组声明依赖」', () => {
  const r = autoSortMods(['a', 'b'], [node('a'), node('b')]);
  assert.equal(r.constraints, 0);
  assert.equal(r.declared, 0);
  assert.equal(r.declarers, 0);
  assert.equal(r.reason, '没有模组声明依赖，顺序保持原样');
});

test('自动排序：依赖指向没装的模组时，要能说出是谁缺了什么', () => {
  // 真实场景：guarantee_weapon_swap 声明 load_after[modding_tools, MultiBind]，两个都没装
  const r = autoSortMods(
    ['a', 'b'],
    [node('a', { loadAfter: ['modding_tools', 'MultiBind'] }), node('b')],
  );
  assert.ok(r.ok);
  assert.equal(r.constraints, 0, '两端不齐的声明不进图');
  assert.equal(r.declared, 2);
  assert.equal(r.declarers, 1);
  assert.deepEqual(r.missing.sort(), ['MultiBind', 'modding_tools']);
  assert.equal(r.reason, '1 个模组声明了 2 条依赖，但指向的模组都没装，没有可调整的约束');
  // 通知里要落到「哪个模组缺哪几个前置」，否则用户没法处理
  assert.deepEqual(r.missingBy, [{ name: 'a', deps: ['modding_tools', 'MultiBind'] }]);
});

test('自动排序：missingBy 按模组分组，重复声明只记一次', () => {
  const r = autoSortMods(
    ['a', 'b', 'c'],
    [
      node('a', { requires: ['x'], loadAfter: ['x', 'y'] }),
      node('b', { loadBefore: ['z'] }),
      node('c'),
    ],
  );
  assert.equal(r.missingBy.length, 2);
  assert.deepEqual(r.missingBy.find((m) => m.name === 'a')?.deps, ['x', 'y']);
  assert.deepEqual(r.missingBy.find((m) => m.name === 'b')?.deps, ['z']);
  assert.deepEqual(r.missing.sort(), ['x', 'y', 'z']);
});

test('自动排序：全都装齐时 missingBy 是空数组', () => {
  const r = autoSortMods(['a', 'b'], [node('a', { requires: ['b'] }), node('b')]);
  assert.deepEqual(r.missing, []);
  assert.deepEqual(r.missingBy, []);
});

test('自动排序：有约束且已满足时，报出满足了几条', () => {
  const r = autoSortMods(['b', 'a'], [node('a', { requires: ['b'], loadAfter: ['b'] }), node('b')]);
  assert.ok(r.ok);
  assert.equal(r.moved.length, 0);
  // 同一个端点对声明两次（require + load_after）只算一条边
  assert.equal(r.constraints, 1);
  assert.equal(r.declared, 2);
  assert.equal(r.reason, '已满足全部 1 条先后约束，没有需要移动的模组');
});

test('自动排序：依赖指向没登记的模组只提示，不阻断排序', () => {
  const r = autoSortMods(['a', 'b'], [node('a', { requires: ['base', 'dmf', 'b'] }), node('b')]);
  assert.ok(r.ok);
  assert.deepEqual(r.order, ['b', 'a']);
  assert.deepEqual(r.missing.sort(), ['base', 'dmf']);
});

test('自动排序：自己 require 自己不会造出死循环', () => {
  const r = autoSortMods(['a', 'b'], [node('a', { requires: ['a'] }), node('b')]);
  assert.ok(r.ok);
  assert.deepEqual(r.order, ['a', 'b']);
});

test('自动排序：只有一个模组时直接返回，不算失败', () => {
  const r = autoSortMods(['a'], [node('a')]);
  assert.ok(r.ok);
  assert.deepEqual(r.order, ['a']);
  assert.equal(r.reason, '只有一个模组，不需要排序');
});

/* ---------------- 按给定顺序重排 ---------------- */

const ORDER_TEXT = ['-- ################################', '-- 注释别动', 'aa', 'bb', '', 'cc'].join('\n');

test('重排：只动模组行的位置，注释与空行留在原地', () => {
  const r = reorderMods(ORDER_TEXT, ['cc', 'aa', 'bb']);
  assert.ok(r.changed);
  const lines = r.text.split('\n');
  assert.equal(lines[0], '-- ################################');
  assert.equal(lines[1], '-- 注释别动');
  assert.equal(lines[2], 'cc');
  assert.equal(lines[3], 'aa');
  assert.equal(lines[4], '');
  assert.equal(lines[5], 'bb');
});

test('重排：顺序没变时返回无变化，不去碰文件', () => {
  const r = reorderMods(ORDER_TEXT, ['aa', 'bb', 'cc']);
  assert.equal(r.changed, false);
  assert.equal(r.text, ORDER_TEXT);
});

test('重排：禁用行的 -- 前缀跟着行走，不会因为挪位置被悄悄启用', () => {
  const text = ['--aa', 'bb'].join('\n');
  const r = reorderMods(text, ['bb', 'aa']);
  assert.ok(r.changed);
  assert.equal(r.text, ['bb', '--aa'].join('\n'));
});

/* ---------------- 拖拽移动（可多选） ---------------- */

const DRAG_TEXT = ['-- 头注释', 'aa', 'bb', 'cc', 'dd'].join('\n');

test('拖动单个：挪到目标行之前', () => {
  const r = moveModsBefore(DRAG_TEXT, ['cc'], 'aa');
  assert.ok(r.changed);
  assert.equal(r.text, ['-- 头注释', 'cc', 'aa', 'bb', 'dd'].join('\n'));
});

test('拖动单个：挪到末尾', () => {
  const r = moveModsBefore(DRAG_TEXT, ['aa'], null);
  assert.ok(r.changed);
  assert.equal(r.text, ['-- 头注释', 'bb', 'cc', 'dd', 'aa'].join('\n'));
});

test('拖动多个：整组移动且组内顺序不变', () => {
  const r = moveModsBefore(DRAG_TEXT, ['bb', 'dd'], 'aa');
  assert.ok(r.changed);
  assert.equal(r.text, ['-- 头注释', 'bb', 'dd', 'aa', 'cc'].join('\n'));
});

test('拖动多个：拖到自己组内某一行时视为没动', () => {
  const r = moveModsBefore(DRAG_TEXT, ['bb', 'cc'], 'cc');
  assert.equal(r.changed, false);
});

test('拖动：目标不存在时拒绝，不乱插', () => {
  const r = moveModsBefore(DRAG_TEXT, ['aa'], 'zz');
  assert.equal(r.changed, false);
  assert.equal(r.reason, 'zz 不在顺序文件里');
});

test('拖动：位置本来就在目标前面时返回无变化', () => {
  const r = moveModsBefore(DRAG_TEXT, ['aa'], 'bb');
  assert.equal(r.changed, false);
});

test('拖动：注释行不会被挤走，还是第一行', () => {
  const r = moveModsBefore(DRAG_TEXT, ['不存在'], 'cc');
  assert.equal(r.changed, false, '没匹配到任何模组就不该动');
  const ok = moveModsBefore(DRAG_TEXT, ['dd'], 'aa');
  assert.ok(ok.text.startsWith('-- 头注释'));
});
/* ---------------- 社区规则表参与排序 ---------------- */

test('规则表约束：before 没排前面时会被拉上来', () => {
  // .mod 里一个字都没写，只靠规则表的「Base 必须在 Skin 前面」
  const r = autoSortMods(
    ['Skin', 'Base'],
    [node('Skin'), node('Base')],
    [{ before: 'Base', after: 'Skin' }],
  );
  assert.ok(r.ok);
  assert.deepEqual(r.order, ['Base', 'Skin']);
  assert.equal(r.ruleConstraints, 1);
  assert.equal(r.moved.length, 2);
});

test('规则表约束：一端没装时既不成边，也不报 missing', () => {
  const r = autoSortMods(['a'], [node('a')], [{ before: 'dmf', after: 'a' }]);
  assert.ok(r.ok);
  assert.deepEqual(r.order, ['a']);
  assert.equal(r.ruleConstraints, 0);
  assert.deepEqual(r.missing, [], '规则表里的名字没装是正常的，不该像依赖那样报缺');
});

test('规则表约束：与 .mod 依赖打架时按成环处理，不输出半对的顺序', () => {
  const r = autoSortMods(
    ['a', 'b'],
    [node('a', { requires: ['b'] }), node('b')],
    [{ before: 'a', after: 'b' }],
  );
  assert.equal(r.ok, false);
  assert.deepEqual(r.cycles.sort(), ['a', 'b']);
  assert.deepEqual(r.order, []);
});

test('钉在最前面：dmf 与必装不进拓扑排序，原样拼在结果头部', () => {
  const r = autoSortMods(
    ['a', 'b', 'dmf'],
    [node('a', { requires: ['b'] }), node('b'), node('dmf')],
    [],
    ['dmf'],
  );
  assert.ok(r.ok);
  assert.deepEqual(r.order, ['dmf', 'b', 'a']);
  assert.deepEqual(r.pinned, ['dmf']);
  assert.equal(r.moved.length, 2, '只有 dmf 和被拉走的 a 换了位置');
});

test('钉在最前面：多个名字按传入顺序排列，重复和没装的忽略', () => {
  const r = autoSortMods(['x', 'y', 'dmf'], [], [], ['dmf', 'x', 'dmf', '没装']);
  assert.ok(r.ok);
  assert.deepEqual(r.pinned, ['dmf', 'x']);
  assert.deepEqual(r.order, ['dmf', 'x', 'y']);
});

test('钉在最前面：跨过它的边被忽略，不会把别的模组一起顶走', () => {
  // Skin 声明依赖 dmf 无关紧要，dmf 反正已经在最前面
  const r = autoSortMods(['Skin', 'dmf'], [node('Skin', { requires: ['dmf'] }), node('dmf')], [], ['dmf']);
  assert.ok(r.ok);
  assert.deepEqual(r.order, ['dmf', 'Skin']);
  assert.equal(r.constraints, 0, '被钉住的一端不参与排序，这条边不该被算作约束');
});
