import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  appendUnlistedRows,
  buildOrderFromScratch,
  dedupeMods,
  insertModAtTop,
  moveModAfter,
  moveModsToTop,
  parseLoadOrder,
  removeMissingRows,
  removeReservedRows,
  serializeLoadOrder,
  setEnabled,
  setKnownFolders,
} from '../core/loadOrder.ts';

/* ---------------------------------- 去重 ---------------------------------- */

test('dedupeMods 保留首行的位置，重复时优先留启用那条', () => {
  const text = ['Reconnect', 'dmf', 'Reconnect', '--Clock', 'clock', ''].join('\n');
  const result = dedupeMods(text);
  assert.equal(result.changed, true);
  const mods = parseLoadOrder(result.text).filter((e) => e.kind === 'mod');
  // Clock 的首行是禁用的 `--Clock`，后面又来了一条启用的 `clock` ——
  // 出现两条本身就是「启用过一次」的痕迹，所以留启用，但仍占第一行的位置
  assert.deepEqual(
    mods.map((m) => `${m.enabled ? '' : '--'}${m.name}`),
    ['Reconnect', 'dmf', 'Clock'],
  );
});

test('dedupeMods 不动注释与空行', () => {
  const text = ['-- 这是我自己写的说明', '', 'dmf', 'dmf', ''].join('\n');
  const result = dedupeMods(text);
  const lines = result.text.split('\n');
  assert.equal(lines[0], '-- 这是我自己写的说明');
  assert.equal(lines[1], '');
  assert.equal(lines[2], 'dmf');
  assert.equal(lines[3], '');
});

test('dedupeMods 没有重复时报告原因而不是空改动', () => {
  const result = dedupeMods('dmf\nClock\n');
  assert.equal(result.changed, false);
  assert.equal(result.reason, '没有重复的模组行');
});

/* --------------------------- 挪到某个模组后面 --------------------------- */

test('moveModAfter 把排在前面的模组挪到依赖之后', () => {
  const text = ['what_stats', 'dmf', 'Clock', ''].join('\n');
  const result = moveModAfter(text, 'what_stats', 'dmf');
  assert.equal(result.changed, true);
  const names = parseLoadOrder(result.text).filter((e) => e.kind === 'mod').map((e) => e.name);
  assert.deepEqual(names, ['dmf', 'what_stats', 'Clock']);
});

test('moveModAfter 已经排在后面时不重复搬动', () => {
  const text = ['dmf', 'what_stats', ''].join('\n');
  const result = moveModAfter(text, 'what_stats', 'dmf');
  assert.equal(result.changed, false);
  assert.match(result.reason ?? '', /已经排在/);
});

test('moveModAfter 大小写不同也能匹配', () => {
  const text = ['WHAT_STATS', 'DMF', ''].join('\n');
  const result = moveModAfter(text, 'what_stats', 'dmf');
  assert.equal(result.changed, true);
  const names = parseLoadOrder(result.text).filter((e) => e.kind === 'mod').map((e) => e.name);
  assert.deepEqual(names, ['DMF', 'WHAT_STATS']);
});

/* ----------------------------- 清理失效的行 ----------------------------- */

test('removeMissingRows 删掉磁盘上没有的模组行，保留注释', () => {
  const text = ['-- 头部说明', 'dmf', 'GhostMod', '', 'Clock', ''].join('\n');
  const result = removeMissingRows(text, ['dmf', 'Clock']);
  assert.equal(result.changed, true);
  assert.deepEqual(result.removed, ['GhostMod']);
  const lines = result.text.split('\n');
  assert.equal(lines[0], '-- 头部说明');
  assert.deepEqual(
    parseLoadOrder(result.text).filter((e) => e.kind === 'mod').map((e) => e.name),
    ['dmf', 'Clock'],
  );
});

test('removeMissingRows 大小写不同算作存在', () => {
  const result = removeMissingRows('Reconnect\n', ['reconnect']);
  assert.equal(result.changed, false);
  assert.deepEqual(result.removed, []);
});

test('removeMissingRows 全部存在时不改文件', () => {
  const text = 'dmf\nClock\n';
  const result = removeMissingRows(text, ['dmf', 'Clock', 'base']);
  assert.equal(result.changed, false);
  assert.equal(result.text, text);
});

/* ------------------------- 补齐未登记的目录 ------------------------- */

test('appendUnlistedRows 把磁盘上没登记的目录追加到末尾', () => {
  const text = ['dmf', 'Clock', ''].join('\n');
  const result = appendUnlistedRows(text, ['dmf', 'Clock', 'NewMod', 'base']);
  assert.equal(result.changed, true);
  assert.deepEqual(result.added, ['NewMod']);
  const names = parseLoadOrder(result.text).filter((e) => e.kind === 'mod').map((e) => e.name);
  assert.deepEqual(names, ['dmf', 'Clock', 'NewMod']);
});

test('appendUnlistedRows 永不把 base 写进顺序文件', () => {
  const result = appendUnlistedRows('dmf\n', ['dmf', 'base']);
  assert.equal(result.changed, false);
  assert.deepEqual(result.added, []);
});

test('appendUnlistedRows 大小写不同不重复追加', () => {
  const result = appendUnlistedRows('Reconnect\n', ['reconnect']);
  assert.equal(result.changed, false);
});

/* ---------------------------- 从零生成顺序 ---------------------------- */

test('buildOrderFromScratch 排除 base 与 dmf（写进去游戏会起不来）', () => {
  const text = buildOrderFromScratch(['Clock', 'base', 'dmf', 'Reconnect']);
  const names = parseLoadOrder(text).filter((e) => e.kind === 'mod').map((e) => e.name);
  assert.deepEqual(names, ['Clock', 'Reconnect']);
});

test('buildOrderFromScratch 生成的行默认都是启用状态', () => {
  const text = buildOrderFromScratch(['Clock', 'dmf', 'Reconnect']);
  const mods = parseLoadOrder(text).filter((e) => e.kind === 'mod');
  assert.equal(mods.length, 2, 'dmf 不进文件');
  assert.ok(mods.every((m) => m.enabled));
});

test('buildOrderFromScratch 空目录列表只得到空文件', () => {
  assert.equal(buildOrderFromScratch([]), '\r\n');
});
/* ------------------------- 带空格的禁用行（Servo 写法） ------------------------- */

test('setKnownFolders 后，`-- 名字` 认成禁用行而不是注释', () => {
  // Servo-Modquisitor 实测就是这么写的：破折号后面带一个空格
  const text = ['Reconnect', '-- Healthbars', '-- 这是我自己写的说明'].join('\n');
  const folders = ['Reconnect', 'Healthbars'];
  const entries = parseLoadOrder(text, folders);
  const mods = entries.filter((e) => e.kind === 'mod');
  assert.deepEqual(mods.map((m) => `${m.name}:${m.enabled}`), ['Reconnect:true', 'Healthbars:false']);
  // 对不上目录的那一行仍然是注释，不会被当成模组渲染进去
  assert.equal(entries[2].kind, 'comment');
});

test('写回时保留 `--` 后面的空格与原行写法', () => {
  const text = ['Reconnect', '-- Healthbars'].join('\n');
  const entries = parseLoadOrder(text, ['Reconnect', 'Healthbars']);
  assert.equal(serializeLoadOrder(entries), 'Reconnect\n-- Healthbars');
});

test('没有目录表时保持保守判定：带空格一律当注释', () => {
  setKnownFolders(null);
  const entries = parseLoadOrder('-- Healthbars');
  assert.equal(entries[0].kind, 'comment');
});

test('setKnownFolders 全局生效，setEnabled 能把带空格的禁用行真正启用', () => {
  setKnownFolders(['Healthbars']);
  const result = setEnabled('-- Healthbars', 'Healthbars', true);
  assert.equal(result.changed, true);
  assert.equal(result.text, 'Healthbars');
  setKnownFolders(null);
});

test('appendUnlistedRows 不追加 dmf / base，普通模组追加到末尾', () => {
  const text = ['-- 头部说明', '-- 第二行说明', '', 'Reconnect', 'Clock'].join('\n');
  const r = appendUnlistedRows(text, ['dmf', 'base', 'Healthbars']);
  const lines = r.text.split('\n');
  assert.equal(lines[0], '-- 头部说明');
  assert.equal(lines[1], '-- 第二行说明');
  assert.equal(lines[2], '');
  // 头部注释不动，dmf 没有被插到第一行模组之前
  assert.equal(lines[3], 'Reconnect');
  assert.equal(lines[4], 'Clock');
  // 普通模组还是追加到末尾
  assert.equal(lines[5], 'Healthbars');
  assert.deepEqual(r.added, ['Healthbars'], 'added 里也不该出现框架目录');
});

test('带多个单词的目录名禁用后仍认作模组，不会变成未登记', () => {
  const text = ['Reconnect', '--Gilded In Her Grace', '-- 这是我自己写的说明'].join('\n');
  const entries = parseLoadOrder(text, ['Reconnect', 'Gilded In Her Grace']);
  assert.equal(entries[1].kind, 'mod');
  assert.equal(entries[1].name, 'Gilded In Her Grace');
  assert.equal(entries[1].enabled, false);
  assert.equal(entries[2].kind, 'comment');
});

test('多单词目录已有禁用行时，appendUnlistedRows 不会重复追加', () => {
  const text = ['Reconnect', '--Gilded In Her Grace', ''].join('\n');
  const folders = ['Reconnect', 'Gilded In Her Grace'];
  setKnownFolders(folders);
  const result = appendUnlistedRows(text, folders);
  setKnownFolders(null);
  assert.equal(result.changed, false);
  assert.deepEqual(result.added, []);
});

test('同名重复行会一起启用/禁用，不留下旧状态', () => {
  const text = ['--Gilded In Her Grace', 'Reconnect', '--Gilded In Her Grace', '--Gilded In Her Grace', ''].join('\n');
  const folders = ['Reconnect', 'Gilded In Her Grace'];
  setKnownFolders(folders);
  const on = setEnabled(text, 'Gilded In Her Grace', true);
  assert.equal(on.changed, true);
  assert.equal(on.text, ['Gilded In Her Grace', 'Reconnect', 'Gilded In Her Grace', 'Gilded In Her Grace', ''].join('\n'));
  const off = setEnabled(on.text, 'Gilded In Her Grace', false);
  assert.equal(off.changed, true);
  assert.equal(off.text, text);
  setKnownFolders(null);
});

test('顺序文件里已经有 dmf 时，removeReservedRows 能整行去掉', () => {
  const text = ['-- 头部', 'dmf', 'Reconnect', 'BASE', 'Clock'].join('\n');
  const r = removeReservedRows(text);
  assert.equal(r.changed, true);
  assert.deepEqual(r.removed, ['dmf', 'BASE']);
  const lines = r.text.split('\n');
  assert.equal(lines[0], '-- 头部');
  assert.deepEqual(lines.slice(1), ['Reconnect', 'Clock']);
});

test('insertModAtTop 遇到已存在的模组不重复插', () => {
  const r = insertModAtTop('Reconnect\nClock', 'clock');
  assert.equal(r.changed, false);
  assert.equal(r.text, 'Reconnect\nClock');
});

test('moveModsToTop 按给定顺序整体前置，保留各自启用状态', () => {
  const text = ['-- 头部注释', '', 'Clock', '--Reconnect', 'ErrorTracker', 'AU'].join('\n');
  const r = moveModsToTop(text, ['Reconnect', 'ErrorTracker']);
  const lines = r.text.split('\n');
  assert.equal(lines[0], '-- 头部注释');
  assert.equal(lines[1], '');
  // Reconnect 原本是禁用的，移到前面后仍然是禁用
  assert.equal(lines[2], '--Reconnect');
  assert.equal(lines[3], 'ErrorTracker');
  assert.equal(lines[4], 'Clock');
});

test('moveModsToTop 已经排好时不做改动', () => {
  const text = ['Reconnect', 'ErrorTracker', 'Clock'].join('\n');
  const r = moveModsToTop(text, ['Reconnect', 'ErrorTracker']);
  assert.equal(r.changed, false);
  assert.equal(r.text, text);
});

test('moveModsToTop 跳过没装在顺序里的名字', () => {
  const r = moveModsToTop('AU\nClock', ['Reconnect', 'Clock']);
  // Reconnect 不在文件里 → 只挪 Clock；不存在「凭空新建一行」这种事
  assert.deepEqual(r.moved, ['Clock']);
  assert.equal(r.text.split('\n')[0], 'Clock');
});
