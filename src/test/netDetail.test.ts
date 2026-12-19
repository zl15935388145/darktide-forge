/**
 * 用 N 网详情补全模组信息：三条规矩各自一条用例，外加幂等。
 * 这里的取值口径直接影响详情面板显示什么，改之前先想清楚「手填 / 作者原文 / N 网」谁压谁。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeNetDetail, netDetailFromCandidate, netDetailFromNexus, netDetailUsable, NET_DETAIL_TTL_MS } from '../core/netDetail.ts';
import type { ModNetDetail } from '../core/netDetail.ts';
import type { InstalledMod } from '../core/types.ts';

function mod(patch: Partial<InstalledMod> = {}): InstalledMod {
  return {
    folder: 'SomeMod',
    path: 'D:\\game\\mods\\SomeMod',
    name: 'SomeMod',
    nameSource: 'folder',
    version: null,
    author: null,
    description: null,
    homepage: null,
    hasModFile: true,
    fileCount: 3,
    bytes: 1024,
    enabled: true,
    orderIndex: 1,
    requires: [],
    loadAfter: [],
    loadBefore: [],
    ...patch,
  };
}

function detail(patch: Partial<ModNetDetail> = {}): ModNetDetail {
  return {
    modId: 42,
    name: 'Quality of Life',
    author: 'someone',
    summary: 'N 网上写的简介',
    version: '2.1',
    pictureUrl: null,
    at: Date.now(),
    ...patch,
  };
}

test('netDetail：从 NexusMod 收敛时按上限截断，空的当 null', () => {
  const long = 'x'.repeat(3000);
  const d = netDetailFromNexus(
    {
      id: 7,
      name: 'A',
      author: null,
      summary: long,
      version: '1.0',
      pictureUrl: 'https://cdn/x.png',
      downloads: 0,
      endorsements: 0,
      updatedAt: null,
      pageUrl: 'https://www.nexusmods.com/warhammer40kdarktide/mods/7',
    },
    123,
  );
  assert.equal(d.modId, 7);
  assert.equal(d.author, null);
  assert.equal(d.summary?.length, 2000);
  assert.equal(d.at, 123);
});

test('netDetail：候选自带数据直接当缓存种子，编号对不上 / 缺名字 / 非 http 封面都判无效', () => {
  const seed = {
    modId: 42,
    name: '  Quality of Life  ',
    author: 'someone',
    summary: 'x'.repeat(3000),
    version: '2.1',
    pictureUrl: 'https://cdn.example/pic.png',
  };
  const d = netDetailFromCandidate(seed, 42, 456);
  assert.deepEqual(d, {
    modId: 42,
    name: 'Quality of Life',
    author: 'someone',
    summary: 'x'.repeat(2000),
    version: '2.1',
    pictureUrl: 'https://cdn.example/pic.png',
    at: 456,
  });
  // 编号对不上：绝不把别的模组数据写进这条缓存
  assert.equal(netDetailFromCandidate(seed, 43, 456), null);
  assert.equal(netDetailFromCandidate({ ...seed, name: '   ' }, 42), null);
  assert.equal(netDetailFromCandidate({ ...seed, pictureUrl: 'javascript:alert(1)' }, 42)?.pictureUrl, null);
  assert.equal(netDetailFromCandidate({ ...seed, pictureUrl: null }, 42)?.pictureUrl, null);
  assert.equal(netDetailFromCandidate(null, 42), null);
  assert.equal(netDetailFromCandidate(seed, 0), null);
});

test('netDetail：编号变了或超过 TTL 都算过期', () => {
  const now = 1_000_000_000_000;
  assert.equal(netDetailUsable(detail({ at: now }), 42, now), true);
  // 用户改了链接：编号对不上，旧缓存必须作废
  assert.equal(netDetailUsable(detail({ at: now }), 43, now), false);
  assert.equal(netDetailUsable(detail({ at: now - NET_DETAIL_TTL_MS - 1 }), 42, now), false);
  assert.equal(netDetailUsable(null, 42, now), false);
});

test('补全：本地缺什么补什么，作者写过的作者与简介不动', () => {
  const merged = mergeNetDetail(mod({ author: '作者自己写的', description: '作者原话' }), detail());
  assert.equal(merged.author, '作者自己写的');
  assert.equal(merged.description, '作者原话');
  // 名字原来只能拿目录名顶，所以换成 N 网的
  assert.equal(merged.name, 'Quality of Life');
  assert.deepEqual(merged.fromNet, ['name']);
  // 版本号不补：N 网给的是「最新版本」，不能冒充已装版本
  assert.equal(merged.version, null);
});

test('补全：作者自己写过的 name 不覆盖（哪怕 N 网也叫别的）', () => {
  const merged = mergeNetDetail(mod({ name: '作者起的名字', nameSource: 'info' }), detail());
  assert.equal(merged.name, '作者起的名字');
  assert.deepEqual(merged.fromNet, ['author', 'description']);
});

test('补全：手填的三个字段永远最高，N 网一个字都不许盖', () => {
  const merged = mergeNetDetail(
    mod({
      name: '我手填的名字',
      nameSource: 'folder',
      author: '我手填的作者',
      description: '我手填的简介',
      overridden: ['name', 'author', 'description'],
    }),
    detail(),
  );
  assert.equal(merged.name, '我手填的名字');
  assert.equal(merged.author, '我手填的作者');
  assert.equal(merged.description, '我手填的简介');
  assert.deepEqual(merged.fromNet, []);
});

test('补全：没有详情时原样返回，不塞 fromNet 垃圾', () => {
  const before = mod();
  const merged = mergeNetDetail(before, null);
  assert.equal(merged.name, 'SomeMod');
  assert.deepEqual(merged.fromNet, []);
  assert.equal(before.fromNet, undefined);
});

test('补全：同一份详情反复合并结果不变（扫盘先合缓存、网络回来再合一次）', () => {
  const once = mergeNetDetail(mod(), detail());
  const twice = mergeNetDetail(once, detail());
  assert.deepEqual(twice.name, once.name);
  assert.deepEqual(twice.author, once.author);
  assert.deepEqual(twice.description, once.description);
  assert.deepEqual(twice.fromNet, once.fromNet);
});