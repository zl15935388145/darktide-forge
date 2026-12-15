import assert from 'node:assert/strict';
import test from 'node:test';
import { glossaryName, shouldTranslateName, tidyNameTranslation, toQueryName } from '../core/translateName.ts';

/* ---------------- 内置词表 ---------------- */

test('词表：接口翻不出来或翻错的名字，直接给定译文', () => {
  assert.equal(glossaryName('Healthbars'), '生命条');
  assert.equal(glossaryName('dmf'), 'DMF 框架');
  assert.equal(glossaryName('Auto Mark'), '自动标记');
  assert.equal(glossaryName('Accurate Curio Names'), '准确的奇物名称'); // 整句也在表里
  assert.equal(glossaryName('Enhanced Descriptions'), null); // 未收录，仍走接口
});

test('词表：按拆词后的形式匹配，写法大小写、分隔符不同也能命中', () => {
  assert.equal(glossaryName('KILL_TRACKER'), '击杀追踪器');
  assert.equal(glossaryName('true-level'), '真实等级');
});

test('词表：没收录的返回 null', () => {
  assert.equal(glossaryName('Reconnect'), null);
  assert.equal(glossaryName(''), null);
});

/* ---------------- 标识符拆词 ---------------- */

test('拆词：下划线换成空格', () => {
  assert.equal(toQueryName('kill_tracker'), 'kill tracker');
  assert.equal(toQueryName('guarantee_weapon_swap'), 'guarantee weapon swap');
  assert.equal(toQueryName('true_level'), 'true level');
});

test('拆词：连字符换成空格', () => {
  assert.equal(toQueryName('Darktide-Forge'), 'Darktide Forge');
});

test('拆词：驼峰按大小写边界拆开', () => {
  assert.equal(toQueryName('NumericUI'), 'Numeric UI');
  assert.equal(toQueryName('GlobalStore'), 'Global Store');
  assert.equal(toQueryName('LetMePlayHavoc'), 'Let Me Play Havoc');
});

test('拆词：本来就正常的英文名不动', () => {
  assert.equal(toQueryName('True Level'), 'True Level');
  assert.equal(toQueryName('Reconnect'), 'Reconnect');
  assert.equal(toQueryName('A La Mode'), 'A La Mode');
});

test('拆词：多余空白压缩掉，首尾清空', () => {
  assert.equal(toQueryName('  spaced   name  '), 'spaced name');
  assert.equal(toQueryName(''), '');
  assert.equal(toQueryName(null), '');
});

/* ---------------- 该不该翻 ---------------- */

test('名称翻译：普通英文名要翻', () => {
  assert.equal(shouldTranslateName('Reconnect'), true);
  assert.equal(shouldTranslateName('True Level'), true);
  assert.equal(shouldTranslateName('A La Mode'), true);
});

test('名称翻译：已经是中文的不翻', () => {
  assert.equal(shouldTranslateName('真等级'), false);
  assert.equal(shouldTranslateName('True Level 中文版'), false);
});

test('名称翻译：太短的名字不翻', () => {
  assert.equal(shouldTranslateName('UI'), false);
  assert.equal(shouldTranslateName(' A '), false);
  assert.equal(shouldTranslateName(''), false);
  assert.equal(shouldTranslateName(null), false);
  assert.equal(shouldTranslateName(undefined), false);
});

test('名称翻译：纯数字与符号不翻', () => {
  assert.equal(shouldTranslateName('2024'), false);
  assert.equal(shouldTranslateName('!!!'), false);
});

test('名称翻译：下划线标识符也要翻（先拆词，别放过）', () => {
  assert.equal(shouldTranslateName('kill_tracker'), true);
  assert.equal(shouldTranslateName('guarantee_weapon_swap'), true);
  assert.equal(shouldTranslateName('true_level'), true);
});

test('名称翻译：纯大写短缩写不翻（接口只会原样返回）', () => {
  assert.equal(shouldTranslateName('DMF'), false);
  assert.equal(shouldTranslateName('DML'), false);
  assert.equal(shouldTranslateName('UI'), false);
});

test('名称翻译：过长的名字不翻（多半是一句话）', () => {
  const long = 'This mod changes the way the game handles reconnection after a mission ends';
  assert.equal(shouldTranslateName(long), false);
});

/* ---------------- 译文能不能用 ---------------- */

test('名称翻译：正常译文保留', () => {
  assert.equal(tidyNameTranslation('Reconnect', '重新连接'), '重新连接');
  assert.equal(tidyNameTranslation('True Level', '真实等级'), '真实等级');
});

test('名称翻译：去掉包裹的引号和结尾句号', () => {
  assert.equal(tidyNameTranslation('Reconnect', '「重新连接」'), '重新连接');
  assert.equal(tidyNameTranslation('Reconnect', '“重新连接”。'), '重新连接');
  assert.equal(tidyNameTranslation('Chat Block', '《聊天屏蔽》'), '聊天屏蔽');
});

test('名称翻译：原样返回视为失败', () => {
  assert.equal(tidyNameTranslation('Reconnect', 'reconnect'), null);
  assert.equal(tidyNameTranslation('Reconnect', 'Reconnect'), null);
});

test('名称翻译：译文没有汉字视为失败', () => {
  assert.equal(tidyNameTranslation('deluxghost', 'Delux Ghost'), null);
});

test('名称翻译：空译文与空原文都返回 null', () => {
  assert.equal(tidyNameTranslation('Reconnect', ''), null);
  assert.equal(tidyNameTranslation('Reconnect', '   '), null);
  assert.equal(tidyNameTranslation('', '重新连接'), null);
  assert.equal(tidyNameTranslation('Reconnect', null), null);
});

test('名称翻译：把名字解释成长句子时拒绝', () => {
  const src = 'Reconnect';
  const junk = '一个可以让玩家在任务结束后使用重试命令快速返回到主菜单并与队友重新连接的模组';
  assert.equal(tidyNameTranslation(src, junk), null);
});

test('名称翻译：长度上限按原文长度放宽，但不超过 20 字', () => {
  // 原文 5 个字符 → 上限 max(20, 20) = 20，19 字可以过
  const ok = '一二三四五六七八九十一二三四五六七八九';
  assert.equal(tidyNameTranslation('Clock', ok), ok);
  // 21 字就拒
  const tooLong = ok + '十一';
  assert.equal(tidyNameTranslation('Clock', tooLong), null);
});