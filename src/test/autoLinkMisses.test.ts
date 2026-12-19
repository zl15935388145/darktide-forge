import assert from 'node:assert/strict';
import test from 'node:test';

import { mergeLinkMiss, parseLinkMisses } from '../core/autoLinkMisses.ts';

/* ---------------- 自动补全「无结果」记录 ----------------
 * 这些记录决定界面把哪些未关联模组标成「N网无结果」。文件损坏要降级成空，
 * 坏行只丢自己；同目录重复记录以最近一次为准，避免旧结论盖掉新结论。
 */

test('没有文件 / 坏 JSON / 形状不对都当空，不抛错', () => {
  assert.deepEqual(parseLinkMisses(null), []);
  assert.deepEqual(parseLinkMisses(''), []);
  assert.deepEqual(parseLinkMisses('{oops'), []);
  assert.deepEqual(parseLinkMisses('{"items":{}}'), []);
  assert.deepEqual(parseLinkMisses('{"items":[null, 3, "x"]}'), []);
});

test('坏目录名丢掉，合法行保留并清洗关键词与时间', () => {
  const raw = JSON.stringify({
    at: 1,
    items: [
      { folder: '../evil', keyword: 'x', at: 1 },
      { folder: 'CON', keyword: 'x', at: 1 },
      { folder: 'no_dodge_jump', keyword: '  no dodge jump  ', at: 123 },
      { folder: 'no_kw', keyword: '   ', at: 'bad' },
      { folder: 'long_kw', keyword: 'k'.repeat(300), at: Infinity },
    ],
  });
  const parsed = parseLinkMisses(raw);
  assert.deepEqual(
    parsed.map((item) => item.folder).sort(),
    ['long_kw', 'no_dodge_jump', 'no_kw'],
  );
  const hit = parsed.find((item) => item.folder === 'no_dodge_jump');
  assert.equal(hit?.keyword, 'no dodge jump');
  assert.equal(hit?.at, 123);
  const noKw = parsed.find((item) => item.folder === 'no_kw');
  assert.equal(noKw?.keyword, '');
  assert.equal(noKw?.at, 0);
  const longKw = parsed.find((item) => item.folder === 'long_kw');
  assert.equal(longKw?.keyword.length, 160);
  assert.equal(longKw?.at, 0);
});

test('同一目录（忽略大小写）只留最近确认的一条', () => {
  const raw = JSON.stringify({
    items: [
      { folder: 'Healthbars', keyword: 'old', at: 10 },
      { folder: 'healthbars', keyword: 'new', at: 20 },
      { folder: 'Other', keyword: 'x', at: 5 },
      { folder: 'HEALTHBARS', keyword: 'older', at: 1 },
    ],
  });
  const parsed = parseLinkMisses(raw);
  assert.equal(parsed.length, 2);
  const hb = parsed.find((item) => item.folder.toLowerCase() === 'healthbars');
  assert.equal(hb?.keyword, 'new');
  assert.equal(hb?.at, 20);
});

test('mergeLinkMiss 覆盖同目录（忽略大小写）并追加新目录', () => {
  const before = [
    { folder: 'Healthbars', keyword: 'old', at: 10 },
    { folder: 'Other', keyword: 'x', at: 5 },
  ];
  const merged = mergeLinkMiss(before, { folder: 'healthbars', keyword: 'new', at: 20 });
  assert.equal(merged.length, 2);
  assert.equal(merged.find((item) => item.folder === 'healthbars')?.keyword, 'new');
  assert.equal(merged.find((item) => item.folder === 'Other')?.keyword, 'x');

  const added = mergeLinkMiss(merged, { folder: 'Third', keyword: 'y', at: 30 });
  assert.equal(added.length, 3);
  assert.equal(added.find((item) => item.folder === 'Third')?.keyword, 'y');
  // 原数组不改
  assert.equal(before[0].keyword, 'old');
});