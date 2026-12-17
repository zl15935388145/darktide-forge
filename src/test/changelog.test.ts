import test from 'node:test';
import assert from 'node:assert/strict';
import { CHANGELOG, changelogOf, changelogSorted, compareVersion, parseReleaseNotes } from '../renderer/src/data/changelog.ts';

test('compareVersion 认 x.y.z 与 v 前缀', () => {
  assert.ok(compareVersion('0.3.1', '0.3.0') > 0);
  assert.ok(compareVersion('v0.3.0', '0.3.0') === 0);
  assert.ok(compareVersion('0.2.0', '0.10.0') < 0);
  assert.ok(compareVersion('1.0', '1.0.0') === 0);
});

test('changelogSorted 按版本倒序，草稿排在对应位置', () => {
  const list = changelogSorted();
  assert.ok(list.length === CHANGELOG.length);
  for (let i = 1; i < list.length; i += 1) {
    assert.ok(compareVersion(list[i - 1].version, list[i].version) > 0, `${list[i - 1].version} 应排在 ${list[i].version} 前面`);
  }
});

test('changelogOf 忽略 v 前缀，找不到返回 null', () => {
  assert.equal(changelogOf('v0.3.0')?.version, '0.3.0');
  assert.equal(changelogOf('9.9.9'), null);
});

test('每个版本都有中英文条目，且 kind 只有三种', () => {
  for (const entry of CHANGELOG) {
    assert.ok(entry.items.length > 0, `${entry.version} 没有条目`);
    for (const item of entry.items) {
      assert.ok(['add', 'tweak', 'fix'].includes(item.kind), `${entry.version} 出现未知 kind ${item.kind}`);
      assert.ok(item.zh.trim().length > 0 && item.en.trim().length > 0, `${entry.version} 有条目缺中英文`);
    }
  }
});

test('parseReleaseNotes：小标题切分类、行首关键字定分类、去掉前缀', () => {
  const raw = ['## 更新内容', '### 新增', '- 新增 HDR 图片支持', '- 通知中心', '### 修复', '- 修复 透明图片识别异常', '随便一句话'].join('\n');
  const items = parseReleaseNotes(raw);
  assert.deepEqual(
    items.map((i) => [i.kind, i.zh]),
    [
      ['add', 'HDR 图片支持'],
      ['add', '通知中心'],
      ['fix', '透明图片识别异常'],
      ['fix', '随便一句话'],
    ],
  );
});

test('parseReleaseNotes：空正文返回空数组，不带 * 与 - 前缀', () => {
  assert.deepEqual(parseReleaseNotes(''), []);
  const items = parseReleaseNotes('* 调整 列表行高\n- 优化 启动速度');
  assert.deepEqual(
    items.map((i) => [i.kind, i.zh]),
    [
      ['tweak', '列表行高'],
      ['tweak', '启动速度'],
    ],
  );
});