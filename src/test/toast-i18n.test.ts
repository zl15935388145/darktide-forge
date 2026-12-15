/**
 * 提示词典的匹配测试。
 *
 * 这块逻辑最容易出的错是「长句被短句抢走」和「占位符填串位」，
 * 两种在界面上表现为一句文不对题的英文，很难在点界面时发现，所以单独测。
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tToast, TOAST_RULE_COUNT } from '../renderer/src/i18n/toast.ts';

test('提示词条不是空的，且有基本规模', () => {
  assert.ok(TOAST_RULE_COUNT > 100);
});

test('中文界面原样返回，不做替换', () => {
  assert.equal(tToast('已加入下载', 'zh'), '已加入下载');
  assert.equal(tToast('已加入下载', 'zh-CN'), '已加入下载');
});

test('静句整句替换', () => {
  assert.equal(tToast('已加入下载', 'en'), 'Added to downloads');
  assert.equal(tToast('已重新扫描 mods 目录', 'en'), 'Rescanned the mods folder');
});

test('占位符按顺序填回，模组名/数量各就各位', () => {
  assert.equal(tToast('已启用 AutoTag', 'en'), 'Enabled AutoTag');
  assert.equal(tToast('已把 3 个必装模组移到最前面', 'en'), 'Moved 3 mandatory mods to the top');
  assert.equal(
    tToast('已删除 11 个旧版本目录（1.2 GB）', 'en'),
    'Deleted 11 old version folders (1.2 GB)',
  );
});

test('长句优先：两个占位的句子不会被一个占位的规则截走', () => {
  // 「已把 X 移到最前面」与「已把 X 移到 Y 前面」只差一个占位，必须选更具体的
  assert.equal(tToast('已把 dmf 移到 AutoTag 前面', 'en'), 'Moved dmf above AutoTag');
  assert.equal(tToast('已把 dmf 移到最前面', 'en'), 'Moved dmf to the top');
});

test('没收录的中文原样返回，不会变成空串或半句英文', () => {
  const unknown = '这是一句还没收录的提示';
  assert.equal(tToast(unknown, 'en'), unknown);
});

test('纯英文与空串直接放过（不消耗正则匹配）', () => {
  assert.equal(tToast('', 'en'), '');
  assert.equal(tToast('Already patched', 'en'), 'Already patched');
});

test('模组名里带中文时照样能匹配到模板', () => {
  assert.equal(tToast('已启用 自动标记', 'en'), 'Enabled 自动标记');
});

test('主进程回来的报错也能翻，占位保留路径/编号', () => {
  assert.equal(tToast('先填 Nexus API Key', 'en'), 'Enter a Nexus API Key first');
  assert.equal(tToast('找不到 mods/Foo，刷新一下列表', 'en'), 'mods/Foo not found — refresh the list');
  assert.equal(tToast('已取消', 'en'), 'Cancelled');
});