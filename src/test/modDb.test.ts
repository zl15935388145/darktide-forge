import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modPageOf, nameMapsOf, parseModDatabase } from '../core/modDb.ts';

/** 造一份与 Servo 的 mod_database.json 形状一致的样本 */
function sample(): unknown {
  return {
    version: '4.0.0',
    mod_database: [
      {
        folder: 'Reconnect',
        name: { en: 'Reconnect', 'zh-hans': '重新连接', 'zh-hant': '重新連線' },
        author: 'Wobin',
        category: 'Utility',
        url: 'https://www.nexusmods.com/warhammer40kdarktide/mods/1390',
      },
      {
        folder: 'dmf',
        name: { en: 'Darktide Mod Framework', 'zh-hans': '暗潮模组框架' },
        author: 'Wobin',
        category: 'Framework',
        url: '',
      },
    ],
  };
}

test('parseModDatabase 读出目录名与简体中文名', () => {
  const result = parseModDatabase(sample());
  assert.equal(result.ok, true);
  assert.equal(result.version, '4.0.0');
  assert.equal(result.entries.length, 2);
  const reconnect = result.entries.find((e) => e.folder === 'Reconnect');
  assert.ok(reconnect);
  assert.equal(reconnect.zh, '重新连接');
  assert.equal(reconnect.name, 'Reconnect');
  assert.equal(reconnect.author, 'Wobin');
});

test('parseModDatabase 优先简体，没有简体退繁体', () => {
  const raw = {
    mod_database: [{ folder: 'TwOnly', name: { 'zh-hant': '僅繁體' } }],
  };
  const result = parseModDatabase(raw);
  assert.equal(result.entries[0].zh, '僅繁體');
});

test('parseModDatabase 统计里带中文名的条数', () => {
  const result = parseModDatabase({
    mod_database: [
      { folder: 'A', name: { 'zh-hans': '甲' } },
      { folder: 'B', name: { en: 'B' } },
      { folder: 'C' },
    ],
  });
  assert.equal(result.ok, true);
  assert.equal(result.entries.length, 3);
  assert.match(result.message, /其中 1 条带中文名/);
});

test('parseModDatabase 丢掉没有 folder 的记录并说明跳过了几条', () => {
  const result = parseModDatabase({
    mod_database: [{ folder: 'A' }, { name: {} }, null, 'x', { folder: '' }],
  });
  assert.equal(result.ok, true);
  assert.equal(result.entries.length, 1);
  assert.match(result.message, /跳过 4 条/);
});

test('parseModDatabase 拒绝带路径分隔符的 folder', () => {
  const result = parseModDatabase({
    mod_database: [{ folder: 'a/b' }, { folder: 'c\\d' }, { folder: '..' }, { folder: 'ok' }],
  });
  assert.equal(result.entries.length, 1);
  assert.equal(result.entries[0].folder, 'ok');
});

test('parseModDatabase 同名目录只留第一条', () => {
  const result = parseModDatabase({
    mod_database: [
      { folder: 'Reconnect', name: { 'zh-hans': '先来的' } },
      { folder: 'reconnect', name: { 'zh-hans': '后来的' } },
    ],
  });
  assert.equal(result.entries.length, 1);
  assert.equal(result.entries[0].zh, '先来的');
});

test('parseModDatabase 对非对象 / 缺数组的文件给出原因', () => {
  assert.equal(parseModDatabase(null).ok, false);
  assert.equal(parseModDatabase([]).ok, false);
  assert.match(parseModDatabase({}).message, /没有 mod_database/);
  assert.match(parseModDatabase({ mod_database: [] }).message, /是空的/);
});

test('parseModDatabase 全部记录都无效时报失败而不是成功空表', () => {
  const result = parseModDatabase({ mod_database: [{ foo: 1 }, { bar: 2 }] });
  assert.equal(result.ok, false);
  assert.match(result.message, /没有一条带合法的 folder/);
});

test('nameMapsOf 同时给出目录名与展示名两张表', () => {
  const parsed = parseModDatabase(
    {
      mod_database: [
        { folder: 'SoloPlay', name: { en: 'Solo Play', 'zh-hans': '单人游玩' } },
        { folder: 'NoZh', name: { en: 'No Chinese' } },
      ],
    },
  );
  const maps = nameMapsOf(parsed.entries);
  assert.equal(maps.byFolder['soloplay'], '单人游玩');
  assert.equal(maps.byName['solo play'], '单人游玩');
  // 没有中文名的条目不该在表里留下空串键
  assert.equal(maps.byFolder['nozh'], undefined);
});

test('modPageOf 命中时给出 N 网地址，未命中给 null', () => {
  const parsed = parseModDatabase(sample());
  assert.equal(
    modPageOf(parsed.entries, 'reconnect'),
    'https://www.nexusmods.com/warhammer40kdarktide/mods/1390',
  );
  // url 为空也当作没有
  assert.equal(modPageOf(parsed.entries, 'dmf'), null);
  assert.equal(modPageOf(parsed.entries, 'nope'), null);
});