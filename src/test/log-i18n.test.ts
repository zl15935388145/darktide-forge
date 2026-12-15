/**
 * 日志正文英文化的测试：只要「消息翻、JSON 不动」这条规则守住就行。
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tLog, LOG_RULE_COUNT } from '../renderer/src/i18n/log.ts';

test('日志词表有基本规模', () => {
  assert.ok(LOG_RULE_COUNT > 60);
});

test('消息翻成英文，JSON 附加信息原样保留', () => {
  const raw = '扫描 mods {"mods":40,"ms":111}';
  assert.equal(tLog(raw, 'en'), 'Scanning mods {"mods":40,"ms":111}');
});

test('没有附加信息的纯消息也能翻', () => {
  assert.equal(tLog('应用启动', 'en'), 'App started');
  assert.equal(tLog('托盘就绪', 'en'), 'Tray ready');
});

test('带路径的消息只翻外壳，路径保持原样', () => {
  assert.equal(tLog('安装成功 AutoTag', 'en'), 'Installed AutoTag');
  assert.equal(tLog('卸载失败 Foo', 'en'), 'Uninstall failed: Foo');
});

test('中文界面与没收录的消息都原样返回', () => {
  assert.equal(tLog('扫描 mods {"mods":40}', 'zh'), '扫描 mods {"mods":40}');
  assert.equal(tLog('一条还没收录的日志', 'en'), '一条还没收录的日志');
});