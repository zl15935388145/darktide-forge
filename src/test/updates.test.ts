/**
 * 更新检查的测试。
 *
 * 版本号比较是这一块唯一的真风险：N 网作者的版本写法毫无规范，
 * 判错一次就会怂恿用户拿旧包覆盖新包，或者天天提醒「有新版」其实早就装好了。
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compareVersions,
  parseModInfo,
  pendingUpdates,
  pickMainFile,
  planUpdates,
  sortUpdateRows,
  updateKind,
  versionSegments,
} from '../core/updates.ts';
import type { ModInfo, VersionRef } from '../core/updates.ts';

test('版本比较：缺省段补 0，1.13 与 1.13.0 判等', () => {
  assert.equal(compareVersions('1.13', '1.13.0'), 0);
  assert.equal(compareVersions('1.13.0', '1.13'), 0);
  assert.equal(compareVersions('1.0', '1'), 0);
});

test('版本比较：数字段按数值而不是字符串', () => {
  assert.equal(compareVersions('1.0.10', '1.0.9'), 1, '字符串比会把 10 排到 9 前面');
  assert.equal(compareVersions('2.1', '10.0'), -1);
  assert.equal(compareVersions('0.9', '0.10'), -1);
});

test('版本比较：v 前缀、多分隔符、空格都吃掉', () => {
  assert.equal(compareVersions('v2.0.1', '2.0.1'), 0);
  assert.equal(compareVersions(' V3.2 ', '3.2'), 0);
  assert.equal(compareVersions('1_2_3', '1.2.3'), 0);
  assert.deepEqual(versionSegments('v1.2.0-beta'), ['1', '2', '0', 'beta']);
});

test('版本比较：预发布后缀不会被当成更新', () => {
  // 作者写 1.0.0-beta 而本地是 1.0.0，不能提示「有新版本」
  assert.equal(compareVersions('1.0.0-beta', '1.0.0') <= 0, true);
  assert.equal(compareVersions('1.0.0', '1.0.0-beta'), 1);
});

test('判定：只有远端更新才提示，本地更新当已最新', () => {
  assert.equal(updateKind('1.14', '1.13').kind, 'update');
  assert.equal(updateKind('1.13', '1.13').kind, 'current');
  assert.equal(updateKind('1.13', '1.14').kind, 'current', '本地反而更新时不该怂恿用户降级');
  assert.equal(updateKind('1.13.0', '1.13').kind, 'current');
});

test('判定：查不到远端版本时说明原因，不假装已最新', () => {
  const missing = updateKind(null, '1.0');
  assert.equal(missing.kind, 'unknown');
  assert.equal(missing.noteCode, 'missingOnNexus');

  const noLocal = updateKind('1.0', null);
  assert.equal(noLocal.kind, 'unknown');
  assert.equal(noLocal.noteCode, 'noLocalVersion', '原因只给码，句子交给界面按语言拼');
});

const ref = (folder: string, modId: number, version: string | null): VersionRef => ({
  folder,
  name: folder,
  modId,
  version,
});

const info = (modId: number, version: string | null): ModInfo => ({ modId, name: null, version, updatedAt: null });

test('计划：有新版排最前，已最新垫底，未知居中', () => {
  const rows = planUpdates(
    [ref('a', 1, '1.0'), ref('b', 2, '2.0'), ref('c', 3, null)],
    new Map<number, ModInfo | null>([
      [1, info(1, '1.0')],
      [2, info(2, '2.5')],
      [3, info(3, '3.0')],
    ]),
  );
  assert.deepEqual(
    rows.map((row) => row.folder),
    ['b', 'c', 'a'],
  );
  assert.equal(rows[0].latest, '2.5');
});

test('计划：某个模组没查到结果时给 unknown，不冒充已最新', () => {
  const rows = planUpdates([ref('a', 1, '1.0')], new Map<number, ModInfo | null>());
  assert.equal(rows[0].kind, 'unknown');
  assert.equal(rows[0].noteCode, 'missingOnNexus');
});

test('计划：pending 只留真需要升的', () => {
  const rows = planUpdates(
    [ref('a', 1, '1.0'), ref('b', 2, '2.0')],
    new Map<number, ModInfo | null>([
      [1, info(1, '1.1')],
      [2, info(2, '2.0')],
    ]),
  );
  assert.equal(pendingUpdates(rows).length, 1);
  assert.equal(pendingUpdates(rows)[0].folder, 'a');
});

test('排序：局部重查合并后按同一把尺子重排，不改原数组', () => {
  // 模拟界面上的场景：原来三条，装完只重查了 b 那条，新结论是「已是最新」
  const before = planUpdates(
    [ref('a', 1, '1.0'), ref('b', 2, '1.0'), ref('c', 3, null)],
    new Map<number, ModInfo | null>([
      [1, info(1, '1.1')],
      [2, info(2, '2.0')],
      [3, info(3, '3.0')],
    ]),
  );
  assert.deepEqual(
    before.map((row) => row.folder),
    ['a', 'b', 'c'],
  );

  const merged = new Map(before.map((row) => [row.folder, row]));
  // 重装后本地变成 2.0，N 网仍是 2.0 —— 这条要落到底部
  const fresh = planUpdates([ref('b', 2, '2.0')], new Map<number, ModInfo | null>([[2, info(2, '2.0')]]));
  for (const row of fresh) merged.set(row.folder, row);

  const sorted = sortUpdateRows([...merged.values()]);
  assert.deepEqual(
    sorted.map((row) => row.folder),
    ['a', 'c', 'b'],
    '有新版仍最前，unknown 居中，刚升级完的落底',
  );
  assert.equal(sorted[2].kind, 'current');
  assert.equal(before[0].folder, 'a', '原数组不能被就地改掉');
});

test('解析 mod info：字段缺失不编造', () => {
  const full = parseModInfo({ mod_id: 19, name: 'DML', version: '0.6.1', updated_timestamp: 1700000000 });
  assert.equal(full?.modId, 19);
  assert.equal(full?.version, '0.6.1');
  assert.match(full?.updatedAt ?? '', /^2023-/);

  // 只有 id 也要能解析出来，版本留空让上层判 unknown
  assert.equal(parseModInfo({ mod_id: 19 })?.version, null);
  assert.equal(parseModInfo({ mod_id: '19' }), null, 'mod_id 必须是数字');
  assert.equal(parseModInfo(null), null);
  assert.equal(parseModInfo({ name: '没有 id' }), null);
});

test('解析 mod info：顺手带上封面图，相对路径拼成绝对地址', () => {
  assert.equal(
    parseModInfo({ mod_id: 14, picture_url: 'https://staticdelivery.nexusmods.com/mods/4943/images/14/a.png' })
      ?.pictureUrl,
    'https://staticdelivery.nexusmods.com/mods/4943/images/14/a.png',
  );
  assert.equal(parseModInfo({ mod_id: 14, picture_url: '/images/14/a.png' })?.pictureUrl, 'https://www.nexusmods.com/images/14/a.png');
  assert.equal(parseModInfo({ mod_id: 14 })?.pictureUrl, null);
  assert.equal(parseModInfo({ mod_id: 14, picture_url: '   ' })?.pictureUrl, null);
});

test('挑主文件：取 MAIN 里最新的，没 MAIN 就返回 null', () => {
  const files = [
    { fileId: 1, category: 'MAIN', uploadedAt: '2024-01-01T00:00:00.000Z' },
    { fileId: 2, category: 'MAIN', uploadedAt: '2025-06-01T00:00:00.000Z' },
    { fileId: 3, category: 'OPTIONAL', uploadedAt: '2026-01-01T00:00:00.000Z' },
  ];
  assert.equal(pickMainFile(files)?.fileId, 2);
  assert.equal(pickMainFile([{ fileId: 9, category: 'OPTIONAL', uploadedAt: null }]), null);
  assert.equal(pickMainFile([]), null);
});