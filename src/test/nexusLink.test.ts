import assert from 'node:assert/strict';
import test from 'node:test';
import { modIdFromHomepage, modPageUrl, parseModIdInput } from '../core/nexusLink.ts';

test('homepage 解析：标准模组页', () => {
  assert.equal(modIdFromHomepage('https://www.nexusmods.com/warhammer40kdarktide/mods/14'), 14);
  assert.equal(modIdFromHomepage('http://nexusmods.com/warhammer40kdarktide/mods/8'), 8);
});

test('homepage 解析：带子路径、查询串、尾斜杠都不影响', () => {
  assert.equal(modIdFromHomepage('https://www.nexusmods.com/warhammer40kdarktide/mods/14/files'), 14);
  assert.equal(modIdFromHomepage('https://www.nexusmods.com/warhammer40kdarktide/mods/14?tab=description'), 14);
  assert.equal(modIdFromHomepage('https://www.nexusmods.com/warhammer40kdarktide/mods/14/'), 14);
  assert.equal(modIdFromHomepage('https://next.nexusmods.com/warhammer40kdarktide/mods/2641'), 2641);
});

test('homepage 解析：省掉游戏段的老写法也认', () => {
  assert.equal(modIdFromHomepage('https://www.nexusmods.com/mods/99'), 99);
});

test('homepage 解析：别的游戏的编号不认（会查错模组）', () => {
  assert.equal(modIdFromHomepage('https://www.nexusmods.com/skyrimspecialedition/mods/14'), null);
});

test('homepage 解析：不是模组页就返回 null', () => {
  assert.equal(modIdFromHomepage('https://www.nexusmods.com/warhammer40kdarktide/mods/'), null);
  assert.equal(modIdFromHomepage('https://www.nexusmods.com/warhammer40kdarktide/mods/category/2'), null);
  assert.equal(modIdFromHomepage('https://www.nexusmods.com/warhammer40kdarktide'), null);
});

test('homepage 解析：非 N 网链接、空值、坏格式一律 null', () => {
  assert.equal(modIdFromHomepage('https://github.com/author/darktide-mod'), null);
  assert.equal(modIdFromHomepage('https://example.com/warhammer40kdarktide/mods/14'), null);
  assert.equal(modIdFromHomepage('javascript:alert(1)'), null);
  assert.equal(modIdFromHomepage(''), null);
  assert.equal(modIdFromHomepage(null), null);
  assert.equal(modIdFromHomepage('不是链接'), null);
});

test('手动关联输入：纯编号也认', () => {
  assert.equal(parseModIdInput('8'), 8);
  assert.equal(parseModIdInput('  1072  '), 1072);
  assert.equal(parseModIdInput('0'), null);
  assert.equal(parseModIdInput('12a'), null);
});

test('手动关联输入：完整链接、漏协议的链接都能认', () => {
  assert.equal(parseModIdInput('https://www.nexusmods.com/warhammer40kdarktide/mods/8'), 8);
  assert.equal(parseModIdInput('www.nexusmods.com/warhammer40kdarktide/mods/8'), 8);
  assert.equal(parseModIdInput('nexusmods.com/warhammer40kdarktide/mods/8?tab=files'), 8);
  assert.equal(parseModIdInput('https://www.nexusmods.com/warhammer40kdarktide/mods/8/files'), 8);
});

test('手动关联输入：别的游戏、非模组页、空值都拒绝', () => {
  assert.equal(parseModIdInput('https://www.nexusmods.com/skyrimspecialedition/mods/8'), null);
  assert.equal(parseModIdInput('https://github.com/a/b'), null);
  assert.equal(parseModIdInput('javascript:alert(1)'), null);
  assert.equal(parseModIdInput(''), null);
  assert.equal(parseModIdInput(null), null);
  assert.equal(parseModIdInput('随便写点什么'), null);
});

test('规范链接：总是拼成暗潮的模组页', () => {
  assert.equal(modPageUrl(8), 'https://www.nexusmods.com/warhammer40kdarktide/mods/8');
});