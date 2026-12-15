import assert from 'node:assert/strict';
import test from 'node:test';
import { pickItemsFromDrop } from '../core/dropPaths.ts';

test('拖拽：单个 zip 直接选中', () => {
  const pick = pickItemsFromDrop(['C:\\Downloads\\FancyHud.zip']);
  assert.deepEqual(pick.archives, ['C:\\Downloads\\FancyHud.zip']);
  assert.deepEqual(pick.rejected, []);
});

test('拖拽：多个 zip 全部保留，顺序与拖进来的一致', () => {
  const pick = pickItemsFromDrop(['C:\\a.zip', 'C:\\b.zip', 'C:\\c.zip']);
  assert.deepEqual(pick.archives, ['C:\\a.zip', 'C:\\b.zip', 'C:\\c.zip']);
  assert.deepEqual(pick.rejected, []);
});

test('拖拽：后缀大小写不敏感', () => {
  assert.deepEqual(pickItemsFromDrop(['C:\\Mod.ZIP']).archives, ['C:\\Mod.ZIP']);
});

test('拖拽：同一个文件重复拖只算一次', () => {
  const pick = pickItemsFromDrop(['C:\\a.zip', 'c:\\A.ZIP']);
  assert.equal(pick.items.length, 1);
});

test('拖拽：7z/rar 也进安装队列（不再是「只支持 zip」）', () => {
  const pick = pickItemsFromDrop(['C:\\Mod.7z', 'C:\\Mod2.rar']);
  assert.deepEqual(pick.archives, ['C:\\Mod.7z', 'C:\\Mod2.rar']);
  assert.equal(pick.rejected.length, 0);
});

test('拖拽：没有扩展名的路径按文件夹收下，压缩包仍然照装', () => {
  const folder = 'C:\\Users\\XYXS\\Documents\\整合包\\FancyHud';
  const pick = pickItemsFromDrop([folder, 'C:\\Mod.zip']);

  assert.deepEqual(pick.items, [
    { path: folder, kind: 'folder' },
    { path: 'C:\\Mod.zip', kind: 'archive' },
  ]);
  assert.deepEqual(pick.archives, ['C:\\Mod.zip']);
  assert.deepEqual(pick.rejected, [], '文件夹不再算被拒');
});

test('拖拽：真的认不出的文件仍然拒绝，同批压缩包不受影响', () => {
  const pick = pickItemsFromDrop(['C:\\notes.txt', 'C:\\Mod.zip']);
  assert.deepEqual(pick.archives, ['C:\\Mod.zip']);
  assert.equal(pick.rejected.length, 1);
  assert.match(pick.rejected[0].reason, /压缩包|文件夹/);
});

test('拖拽：空列表与空字符串不会崩', () => {
  assert.deepEqual(pickItemsFromDrop([]).items, []);
  assert.deepEqual(pickItemsFromDrop(['']).items, []);
});

test('拖拽：带点的模组名不会被当成扩展名拒掉', () => {
  // 目录名里带版本号很常见；只要点后面不是 1-5 位字母数字，就还是当文件夹
  const dir = 'C:\\mods\\BetterUI.v2.1';
  const pick = pickItemsFromDrop([dir]);
  assert.equal(pick.items.length, 1);
  assert.deepEqual(pick.rejected, []);
});