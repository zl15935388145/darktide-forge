/**
 * 加载顺序统一移动算法。
 *
 * 这组用例对着任务清单 H 一节逐条写：单个上下移、连续/非连续批量、置顶置底、
 * 插到目标上下方、拖到自身、目标在组内、空列表、单条、撤销回放（用 moveMods 反向搬）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dropToMove, isMovePosition, moveMods } from '../core/moveMods.ts';
import { parseLoadOrder, reorderMods, serializeLoadOrder, setKnownFolders } from '../core/loadOrder.ts';

const LIST = ['a', 'b', 'c', 'd', 'e'];

test('单个模组往上挪一格', () => {
  const r = moveMods(LIST, ['c'], 'b', 'before');
  assert.equal(r.changed, true);
  assert.deepEqual(r.order, ['a', 'c', 'b', 'd', 'e']);
  assert.deepEqual(r.moved, ['c']);
});

test('单个模组往下挪一格', () => {
  const r = moveMods(LIST, ['b'], 'c', 'after');
  assert.equal(r.changed, true);
  assert.deepEqual(r.order, ['a', 'c', 'b', 'd', 'e']);
});

test('连续多选整组往下搬，组内顺序不变', () => {
  // 把 b c 搬到 d 后面
  const r = moveMods(LIST, ['c', 'b'], 'd', 'after');
  assert.deepEqual(r.order, ['a', 'd', 'b', 'c', 'e']);
  assert.deepEqual(r.moved, ['b', 'c']);
});

test('非连续多选也按原顺序成组', () => {
  // 传进来的顺序故意打乱，结果必须还是 a c e 的原有先后
  const r = moveMods(LIST, ['e', 'a', 'c'], 'd', 'after');
  assert.deepEqual(r.order, ['b', 'd', 'a', 'c', 'e']);
});

test('批量移到最前', () => {
  const r = moveMods(LIST, ['d', 'e'], null, 'start');
  assert.deepEqual(r.order, ['d', 'e', 'a', 'b', 'c']);
});

test('批量移到最后', () => {
  const r = moveMods(LIST, ['a', 'c'], null, 'end');
  assert.deepEqual(r.order, ['b', 'd', 'e', 'a', 'c']);
});

test('移到指定模组上方 / 下方', () => {
  assert.deepEqual(moveMods(LIST, ['e'], 'a', 'before').order, ['e', 'a', 'b', 'c', 'd']);
  assert.deepEqual(moveMods(LIST, ['a'], 'e', 'after').order, ['b', 'c', 'd', 'e', 'a']);
});

test('拖到自身位置：不产生变化', () => {
  const r = moveMods(LIST, ['c'], 'c', 'before');
  assert.equal(r.changed, false);
  assert.equal(r.reason, '目标是移动组里的模组，不能插到自己的组里');
  assert.deepEqual(r.order, LIST);
  // 插到自己紧邻的下一行上方，等于原地
  const same = moveMods(LIST, ['c'], 'd', 'before');
  assert.equal(same.changed, false);
  assert.equal(same.reason, '已经在这个位置了');
});

test('目标属于选中组：整单拒绝', () => {
  const r = moveMods(LIST, ['b', 'c', 'd'], 'c', 'after');
  assert.equal(r.changed, false);
  assert.match(String(r.reason), /移动组/);
});

test('空列表 / 只有一个模组', () => {
  assert.equal(moveMods([], ['a'], null, 'start').changed, false);
  assert.equal(moveMods([], ['a'], null, 'start').reason, '加载顺序是空的');
  assert.equal(moveMods(['only'], ['only'], null, 'start').changed, false);
  // 只有一条时插到自己的上下方都不该动
  assert.equal(moveMods(['only'], ['only'], null, 'end').changed, false);
});

test('空选择 / 目标不存在 / 大小写不一致', () => {
  assert.equal(moveMods(LIST, [], 'b', 'before').reason, '没有要移动的模组');
  assert.match(String(moveMods(LIST, ['a'], 'zzz', 'before').reason), /不在加载顺序里/);
  // Windows 上大小写不敏感：传大写也要能命中，并且输出保持原写法
  const r = moveMods(LIST, ['E'], 'A', 'before');
  assert.equal(r.changed, true);
  assert.deepEqual(r.order, ['e', 'a', 'b', 'c', 'd']);
});

test('重复 ID：同一名字出现两次时一起搬，不弄丢也不复制', () => {
  const dup = ['a', 'b', 'a', 'c'];
  const r = moveMods(dup, ['a'], null, 'end');
  assert.equal(r.changed, true);
  assert.deepEqual(r.order, ['b', 'c', 'a', 'a']);
  assert.equal(r.order.length, dup.length);
});

test('结果长度和元素集合必须与原列表一致', () => {
  const r = moveMods(LIST, ['a', 'b'], 'c', 'before');
  assert.equal(r.order.length, LIST.length);
  assert.deepEqual([...r.order].sort(), [...LIST].sort());
});

test('拖拽落点换算：上半边 before、下半边 after、空白处 end', () => {
  const list = ['a', 'b', 'c'];
  assert.deepEqual(dropToMove(list, ['c'], 'a', 'top').order, ['c', 'a', 'b']);
  assert.deepEqual(dropToMove(list, ['a'], 'c', 'bottom').order, ['b', 'c', 'a']);
  assert.deepEqual(dropToMove(list, ['a'], null, 'bottom').order, ['b', 'c', 'a']);
});

test('isMovePosition 只认四个合法值', () => {
  for (const p of ['before', 'after', 'start', 'end']) assert.equal(isMovePosition(p), true);
  for (const p of ['', 'above', 1, null, undefined]) assert.equal(isMovePosition(p), false);
});

test('撤销：反向调用能回到原顺序', () => {
  const before = LIST;
  const moved = moveMods(before, ['b', 'c'], 'e', 'after');
  assert.deepEqual(moved.order, ['a', 'd', 'e', 'b', 'c']);
  const back = moveMods(moved.order, ['b', 'c'], 'a', 'after');
  assert.deepEqual(back.order, ['a', 'b', 'c', 'd', 'e']);
});

test('写回文件后重新读取，顺序一致（保存 → 重载）', () => {
  const text = ['# DML 模板注释', 'a', 'b', '-- c', '', 'd'].join('\n');
  const folders = ['a', 'b', 'c', 'd'];
  // 主进程读写前会灌一次目录表；`-- c` 这种带空格的禁用行只有命中目录才算模组
  setKnownFolders(folders);
  try {
    const names = parseLoadOrder(text)
      .filter((e) => e.kind === 'mod')
      .map((e) => e.name);
    assert.deepEqual(names, ['a', 'b', 'c', 'd']);

    const moved = moveMods(names, ['d', 'a'], 'b', 'after');
    const edited = reorderMods(text, moved.order);
    assert.equal(edited.changed, true);

    // 注释、空行、禁用前缀原样保留
    const lines = edited.text.split('\n');
    assert.equal(lines[0], '# DML 模板注释');
    assert.equal(lines[4], '');
    const reread = parseLoadOrder(edited.text)
      .filter((e) => e.kind === 'mod')
      .map((e) => e.name);
    assert.deepEqual(reread, ['b', 'a', 'd', 'c']);
    assert.equal(serializeLoadOrder(parseLoadOrder(edited.text)), edited.text);
    // 同一份顺序再走一次 reorder 不应再有改动
    assert.equal(reorderMods(edited.text, reread).changed, false);
  } finally {
    setKnownFolders(null);
  }
});