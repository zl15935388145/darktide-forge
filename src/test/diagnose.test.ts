/**
 * 诊断规则的回归测试。
 *
 * 重点守两件事：
 * 1. 该报错的必须报错（DML 缺失、依赖缺失、磁盘满），这些是「模组不生效」的真实原因；
 * 2. 环境正常时不能冒出 error —— 满屏红色会让用户彻底忽略这一页。
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkDiagnose, formatDiagnoseReport, humanBytes } from '../core/diagnose.ts';
import type { DiagnoseFacts } from '../core/diagnose.ts';

/** 一台「什么都装好了」的机器，各用例只覆盖自己要测的那几个字段 */
function facts(patch: Partial<DiagnoseFacts> = {}): DiagnoseFacts {
  return {
    appVersion: '0.1.0',
    platform: 'win32',
    packaged: true,
    gamePath: 'C:/game',
    gamePathExists: true,
    modsDirExists: true,
    hasDml: true,
    hasDmf: true,
    hasToggleScript: true,
    hasBundlePatch: true,
    probeMissing: [],
    modCount: 3,
    enabledCount: 2,
    missingFolders: 0,
    unlistedCount: 0,
    brokenFolders: [],
    orderFileExists: true,
    orderEol: 'CRLF',
    orderBytes: 220,
    depErrors: 0,
    depWarns: 0,
    amlMods: 0,
    dmfEnabled: true,
    nexusKeySet: true,
    accountName: 'nexus-user',
    accountPremium: true,
    translateConfigured: true,
    translateEngine: 'offline',
    translateEnabled: true,
    logsDir: 'C:/AppData/logs',
    logsBytes: 4096,
    trashCount: 2,
    diskFreeBytes: 100 * 1024 * 1024 * 1024,
    ...patch,
  };
}

const ids = (list: { id: string }[]): string[] => list.map((i) => i.id);

test('诊断：环境齐全时不出现 error 与 warn', () => {
  const result = checkDiagnose(facts());
  assert.equal(result.counts.error, 0);
  assert.equal(result.counts.warn, 0);
  assert.equal(result.headline, '关键项都通过了');
});

test('诊断：没设游戏目录只报一条，并且给出怎么修', () => {
  const result = checkDiagnose(facts({ gamePath: null, gamePathExists: false, modsDirExists: false }));
  assert.ok(ids(result.items).includes('game-path'));
  const item = result.items.find((i) => i.id === 'game-path');
  assert.equal(item?.status, 'error');
  assert.ok(item?.fix && item.fix.length > 0, '改法不能是空的');
  // 没目录时不该再刷 DML / DMF / 顺序这些下游问题
  assert.equal(result.items.some((i) => i.id === 'dml'), false);
  assert.equal(result.items.some((i) => i.id === 'order-file'), false);
});

test('诊断：缺 DML 是 error，缺 DMF 是 warn', () => {
  const noDml = checkDiagnose(facts({ hasDml: false }));
  const dml = noDml.items.find((i) => i.id === 'dml');
  assert.equal(dml?.status, 'error');
  assert.match(dml?.title ?? '', /Mod Loader/);
  assert.ok((dml?.fix ?? '').includes('mod 19'), '应该告诉用户装哪个');

  const noDmf = checkDiagnose(facts({ hasDmf: false, dmfEnabled: null }));
  assert.equal(noDmf.items.find((i) => i.id === 'dmf')?.status, 'warn');
});

test('诊断：DMF 装了、没写进顺序文件 —— 这是正确状态，不报警', () => {
  const result = checkDiagnose(facts({ dmfRegistered: false }));
  const dmf = result.items.find((i) => i.id === 'dmf');
  assert.equal(dmf?.status, 'ok');
  assert.match(dmf?.detail ?? '', /没有写进/);
});

test('诊断：dmf 被写进顺序文件要报 error（游戏会起不来），并给「移除」按钮', () => {
  const result = checkDiagnose(facts({ dmfRegistered: true }));
  const dmf = result.items.find((i) => i.id === 'dmf');
  assert.equal(dmf?.status, 'error');
  assert.match(dmf?.detail ?? '', /启动/);
  assert.equal(dmf?.action?.kind, 'repair-order');
  assert.equal(dmf?.action?.kind === 'repair-order' ? dmf.action.task : null, 'reserved');
});

test('诊断：没打补丁 vs 打了补丁，只有前者出提醒', () => {
  assert.equal(checkDiagnose(facts({ hasBundlePatch: false })).items.find((i) => i.id === 'bundle')?.status, 'warn');
  assert.equal(checkDiagnose(facts({ hasBundlePatch: true })).items.find((i) => i.id === 'bundle')?.status, 'ok');
});

test('诊断：依赖检查已取消，depErrors 不再产出条目', () => {
  const result = checkDiagnose(facts({ depErrors: 3 }));
  // 依赖页删掉后，这条判定也一起撤了；这里锁住「不要偷偷回来」这个约定
  assert.equal(result.items.some((i) => i.id === 'deps'), false);
});

test('诊断：目录里没有 .mod 的文件被列出来，最多点三个名字', () => {
  const result = checkDiagnose(facts({ brokenFolders: ['一层/二层', 'b', 'c', 'd'] }));
  const item = result.items.find((i) => i.id === 'broken-folders');
  assert.equal(item?.status, 'warn');
  assert.match(item?.detail ?? '', /等 4 个/);
});

test('诊断：磁盘 300 MB 报 error，1.2 GB 报 warn', () => {
  assert.equal(checkDiagnose(facts({ diskFreeBytes: 300 * 1024 * 1024 })).items.find((i) => i.id === 'disk')?.status, 'error');
  assert.equal(checkDiagnose(facts({ diskFreeBytes: 1.2 * 1024 * 1024 * 1024 })).items.find((i) => i.id === 'disk')?.status, 'warn');
});

test('诊断：拿不到磁盘信息时不出这一项，而不是显示 0', () => {
  const result = checkDiagnose(facts({ diskFreeBytes: null }));
  assert.equal(result.items.some((i) => i.id === 'disk'), false);
});

test('诊断：没设游戏目录时，磁盘说的是程序数据盘而不是游戏盘', () => {
  const result = checkDiagnose(facts({ gamePath: null, gamePathExists: false }));
  const detail = result.items.find((i) => i.id === 'disk')?.detail ?? '';
  assert.match(detail, /程序数据所在盘/);
  assert.equal(detail.includes('游戏所在盘'), false, '没有游戏目录还说游戏盘，用户会以为是在测游戏盘');
});

test('诊断：免费账号与没配 key 都只是 info', () => {
  const free = checkDiagnose(facts({ accountPremium: false }));
  assert.equal(free.items.find((i) => i.id === 'nexus')?.status, 'info');

  const noKey = checkDiagnose(facts({ nexusKeySet: false, accountName: null, accountPremium: null }));
  assert.equal(noKey.items.find((i) => i.id === 'nexus')?.status, 'info');
});

test('诊断：AML 那条用大白话解释，标题不直接甩缩写', () => {
  const result = checkDiagnose(facts({ amlMods: 7 }));
  const item = result.items.find((i) => i.id === 'aml');
  assert.equal(item?.status, 'info');
  assert.match(item?.title ?? '', /7 个模组写了「加载先后」说明/);
  assert.equal((item?.title ?? '').includes('AML'), false);
  assert.match(item?.detail ?? '', /Auto Mod Loading and Ordering/);
  assert.match(item?.fix ?? '', /不需要处理/);
});

test('诊断：有模组但全禁用会单独说一句', () => {
  const result = checkDiagnose(facts({ modCount: 4, enabledCount: 0 }));
  const item = result.items.find((i) => i.id === 'mods-count');
  assert.match(item?.detail ?? '', /全部处于禁用/);
  assert.ok(item?.fix, '要告诉用户去哪打开');
});

test('报告：分组标题、状态词、处理建议都在，且按组聚合', () => {
  const f = facts({ hasDml: false });
  const result = checkDiagnose(f);
  const text = formatDiagnoseReport(f, result, new Date(2026, 11, 11, 20, 30, 5));

  assert.match(text, /Darktide Forge 诊断报告/);
  assert.match(text, /2026-12-11 20:30:05/);
  assert.match(text, /【游戏与加载器】/);
  assert.match(text, /\[错误\] 缺少 Darktide Mod Loader/);
  assert.match(text, /处理：/);
  // 报告里要提前说清带路径，不能让人糊里糊涂贴出去
  assert.match(text, /本机的真实路径/);
  // 每组标题只出现一次
  assert.equal(text.split('【游戏与加载器】').length - 1, 1);
});

test('体积格式化：边界值不失真', () => {
  assert.equal(humanBytes(0), '0 B');
  assert.equal(humanBytes(1023), '1023 B');
  assert.equal(humanBytes(1024), '1.0 KB');
  assert.equal(humanBytes(1536), '1.5 KB');
  assert.equal(humanBytes(1024 * 1024 * 3.25), '3.3 MB');
  assert.equal(humanBytes(1024 * 1024 * 1024 * 2), '2.0 GB');
});

test('诊断：离线引擎按模型判断，模型就绪就不再提示没配翻译', () => {
  const ready = checkDiagnose(facts({ translateEngine: 'offline', translateConfigured: true }));
  const item = ready.items.find((i) => i.id === 'translate');
  assert.equal(item?.status, 'ok');
  assert.match(item?.title ?? '', /离线/);

  const missing = checkDiagnose(facts({ translateEngine: 'offline', translateConfigured: false }));
  const miss = missing.items.find((i) => i.id === 'translate');
  assert.equal(miss?.status, 'info');
  assert.equal(miss?.key, 'translateNeedModel');
  assert.match(miss?.fix ?? '', /下载模型/);
});

test('诊断：有道引擎没填密钥才提示填 appKey', () => {
  const result = checkDiagnose(facts({ translateEngine: 'youdao', translateConfigured: false }));
  const item = result.items.find((i) => i.id === 'translate');
  assert.equal(item?.key, 'translateMissing');
  assert.match(item?.fix ?? '', /appKey/);
});

test('诊断：下载相关检测已移除', () => {
  const idsNow = ids(checkDiagnose(facts()).items);
  assert.equal(idsNow.includes('ingest'), false);
  assert.equal(idsNow.includes('aria2'), false);
});
