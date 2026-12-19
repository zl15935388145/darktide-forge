import assert from 'node:assert/strict';
import test from 'node:test';
import { pruneUpdateCache, sanitizeUpdateCache } from '../core/updateCache.ts';

/* ---------------- 更新快照（issue #2 第 3 条） ----------------
 * 快照存在 AppData 里，用户可能手改坏、旧版本也可能留下字段不全的旧格式。
 * 读的时候一律按「不认识的当没有」处理 —— 坏一行只丢一行，不能整个界面跟着崩，
 * 更不能把不存在的目录算进「可更新」数量。
 */

const row = (folder: string, modId: number) => ({
  folder,
  name: folder,
  modId,
  version: '1.0.0',
  latest: '1.1.0',
  kind: 'update' as const,
  noteCode: null,
  updatedAt: null,
});

test('老缓存里只有中文整句、没有 noteCode：按 kind 与 latest 反推原因码', () => {
  const cache = sanitizeUpdateCache({
    checkedAt: 1_700_000_000_000,
    rows: [
      { folder: 'A', modId: 1, kind: 'unknown', latest: null, note: 'N 网上查不到这个模组（可能已被作者隐藏或删除）' },
      { folder: 'B', modId: 2, kind: 'unknown', latest: '1.2.0', note: 'N 网上是 1.2.0，本地没记下版本号' },
    ],
  });
  assert.ok(cache);
  assert.equal(cache.rows[0].noteCode, 'missingOnNexus');
  assert.equal(cache.rows[1].noteCode, 'noLocalVersion');
});

test('正常快照原样读出来', () => {
  const cache = sanitizeUpdateCache({
    checkedAt: 1_700_000_000_000,
    rows: [row('A', 1), row('B', 2)],
    skippedFolders: ['C'],
    message: '说明',
  });
  assert.ok(cache);
  assert.equal(cache.rows.length, 2);
  assert.deepEqual(cache.skippedFolders, ['C']);
  assert.equal(cache.message, '说明');
});

test('结构不对就整份不认：缺时间戳、rows 不是数组', () => {
  assert.equal(sanitizeUpdateCache(null), null);
  assert.equal(sanitizeUpdateCache('x'), null);
  assert.equal(sanitizeUpdateCache({ rows: [] }), null);
  assert.equal(sanitizeUpdateCache({ checkedAt: 0, rows: [] }), null);
  assert.equal(sanitizeUpdateCache({ checkedAt: 1, rows: {} }), null);
});

test('坏行只丢自己：缺目录名、编号不合法、kind 不认识', () => {
  const cache = sanitizeUpdateCache({
    checkedAt: 1,
    rows: [
      row('Good', 7),
      { folder: '', modId: 1, kind: 'update' },
      { folder: 'NoId', modId: 0, kind: 'update' },
      { folder: 'BadKind', modId: 3, kind: 'nope' },
      { folder: 'NoName', modId: 4, kind: 'current', name: '' },
    ],
    skippedFolders: ['ok', 5, ''],
  });
  assert.ok(cache);
  assert.deepEqual(
    cache.rows.map((r) => r.folder),
    ['Good', 'NoName'],
  );
  // 名字缺失时退回目录名，界面上不会出现空白行
  assert.equal(cache.rows[1].name, 'NoName');
  assert.deepEqual(cache.skippedFolders, ['ok']);
});

test('字符串形式的编号能认，小数和负数不认', () => {
  const cache = sanitizeUpdateCache({
    checkedAt: 1,
    rows: [
      { ...row('Str', 1), modId: '12' },
      { ...row('Float', 1), modId: 1.5 },
      { ...row('Neg', 1), modId: -3 },
    ],
  });
  assert.ok(cache);
  assert.deepEqual(
    cache.rows.map((r) => r.modId),
    [12],
  );
});

test('按磁盘上还在的目录裁：卸载掉的不再算进可更新', () => {
  const cache = sanitizeUpdateCache({
    checkedAt: 1,
    rows: [row('Keep', 1), row('Gone', 2)],
    skippedFolders: ['keep2', 'gone2'],
    message: null,
  });
  assert.ok(cache);
  const pruned = pruneUpdateCache(cache, ['Keep', 'KEEP2']);
  assert.deepEqual(
    pruned.rows.map((r) => r.folder),
    ['Keep'],
  );
  assert.deepEqual(pruned.skippedFolders, ['keep2'], '目录名大小写不一致也要认出来');
  assert.equal(pruned.checkedAt, 1, '裁一遍不该改变「上次查过」的时间');
});