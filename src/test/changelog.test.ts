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

test('parseReleaseNotes：识别 GitHub atom feed 的 HTML 正文，不把标签当条目', () => {
  const raw = [
    '&lt;h3&gt;新增&lt;/h3&gt;',
    '<h3>新增</h3>',
    '<ul>',
    '<li>新增 启动游戏前检测 <code>Darktide.exe</code> 是否运行</li>',
    '<li>新增 冲突双卡片 &amp; 中文简介</li>',
    '</ul>',
    '<h3>调整</h3>',
    '<ul>',
    '<li>调整 扫描缓存优化</li>',
    '</ul>',
    '<h3>修复</h3>',
    '<ul>',
    '<li>修复 禁用模组跑到未登记</li>',
    '<li>修复 已标记链接混入自动补全</li>',
    '</ul>',
    '<hr>',
    '<p>已安装 0.4.0 的用户可直接覆盖安装。</p>',
  ].join('\n');
  const items = parseReleaseNotes(raw);
  assert.deepEqual(
    items.map((i) => [i.kind, i.zh]),
    [
      ['add', '启动游戏前检测 Darktide.exe 是否运行'],
      ['add', '冲突双卡片 & 中文简介'],
      ['tweak', '扫描缓存优化'],
      ['fix', '禁用模组跑到未登记'],
      ['fix', '已标记链接混入自动补全'],
    ],
  );
  assert.ok(items.every((i) => !/[<>]/.test(i.zh) && !i.zh.includes('已安装 0.4.0')), '不应残留 HTML 标签或覆盖安装提示');
});

test('parseReleaseNotes：Markdown 分隔线后的覆盖安装提示同样跳过', () => {
  const raw = ['### 新增', '- 新增 冲突卡片', '---', '已安装 0.4.0 的用户可直接覆盖安装。'].join('\n');
  const items = parseReleaseNotes(raw);
  assert.deepEqual(
    items.map((i) => [i.kind, i.zh]),
    [['add', '冲突卡片']],
  );
});