/**
 * 离线翻译的译文后处理。
 *
 * 这几条规则的目的不是「把机翻改好」，而是把离线模型那些一眼能看出来、
 * 且改法确定的毛病挡掉（健康棒、模式/模组、半角标点）。
 * 每条用例背后都有一个真实的输出样本。
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  OFFLINE_MODEL_BYTES,
  formatMb,
  offlineStateText,
  tidyOfflineTranslation,
} from '../core/offlineTranslate.ts';
import type { OfflineStatus } from '../core/offlineTranslate.ts';

const baseStatus: OfflineStatus = { state: 'missing', progress: -1, bytes: 0, message: '', dir: '' };

test('后处理：压缩多余空格、去掉首尾空白', () => {
  // 汉字之间的空格也一起收掉：中文排版里不该出现「重新 连接」
  assert.equal(tidyOfflineTranslation('  重新   连接  '), '重新连接');
});

test('后处理：health bar 被直译成「健康棒」时换成「血条」', () => {
  const out = tidyOfflineTranslation('让你看到敌人的健康棒。', 'see enemy health bars');
  assert.equal(out, '让你看到敌人的血条。');
});

test('后处理：原文说的是 mod，译文里的「模式」改回「模组」', () => {
  const out = tidyOfflineTranslation('这个模式显示了你的真实等级。', 'This mod shows your true level.');
  assert.equal(out, '这个模组显示了你的真实等级。');
});

test('后处理：原文同时提到 mode（游戏模式）时不动「模式」', () => {
  // 这种情况下「模式」是对的，改了反而错
  const out = tidyOfflineTranslation('这个模式会改变游戏模式。', 'This mod changes the game mode.');
  assert.equal(out, '这个模式会改变游戏模式。');
});

test('后处理：中文之间的空格去掉（模型给的「恢复了 原装货速度」）', () => {
  assert.equal(tidyOfflineTranslation('这个模组恢复了 原装货速度的火炮'), '这个模组恢复了原装货速度的火炮');
  // 中英混排的空格要留着，那是该有的间距
  assert.equal(tidyOfflineTranslation('使用 Bolter 武器'), '使用 Bolter 武器');
});

test('后处理：中文标点两侧的空格去掉', () => {
  assert.equal(tidyOfflineTranslation('全面重塑人才树。 每一类都有三种路径。'), '全面重塑人才树。每一类都有三种路径。');
  assert.equal(tidyOfflineTranslation('完全兼容其他模组 。'), '完全兼容其他模组。');
});

test('后处理：中文旁边的半角逗号、冒号换成全角，前面多余的空格一并去掉', () => {
  const out = tidyOfflineTranslation('标记特殊的敌人 , 标记一个浮动图标 : 这样就能追踪');
  assert.equal(out, '标记特殊的敌人，标记一个浮动图标：这样就能追踪');
});

test('后处理：句末半角句点换句号，小数点不动', () => {
  assert.equal(tidyOfflineTranslation('充能需要 1.5 秒.'), '充能需要 1.5 秒。');
  assert.equal(tidyOfflineTranslation('版本 2.0'), '版本 2.0');
});

test('后处理：空输入返回空串，不抛错', () => {
  assert.equal(tidyOfflineTranslation(''), '');
  assert.equal(tidyOfflineTranslation('   '), '');
});

test('体积格式化：100 MB 以上不带小数，小的保留一位', () => {
  assert.equal(formatMb(0), '0 MB');
  assert.equal(formatMb(-1), '0 MB');
  assert.equal(formatMb(OFFLINE_MODEL_BYTES), '114 MB');
  assert.equal(formatMb(1.5 * 1024 * 1024), '1.5 MB');
});

test('状态文案：四种状态各自给人话', () => {
  assert.match(offlineStateText({ ...baseStatus, state: 'missing' }), /还没下载/);
  assert.match(offlineStateText({ ...baseStatus, state: 'downloading', progress: 42 }), /42%/);
  assert.match(offlineStateText({ ...baseStatus, state: 'downloading', progress: -1 }), /正在准备/);
  assert.match(offlineStateText({ ...baseStatus, state: 'error', message: '下载失败' }), /下载失败/);
  assert.match(offlineStateText({ ...baseStatus, state: 'ready', bytes: 114 * 1024 * 1024 }), /已就绪/);
});