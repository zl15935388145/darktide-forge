import assert from 'node:assert/strict';
import test from 'node:test';
import { zipSync, strToU8 } from 'fflate';
import {
  appendMod, disableAll, moveMod, moveModBy, parseLoadOrder, removeMod,
  serializeLoadOrder, setEnabled, setEnabledMany, detectEol, checkOrder, findUnlisted,
} from '../core/loadOrder.ts';
import { planInstall, isUnsafePath, assertInside } from '../core/zipPlan.ts';
import { inputFor, makeSign, splitForTranslate, cacheKey, translateText } from '../core/youdao.ts';

const SAMPLE = [
  '-- 我自己整理的顺序，别删',
  'settings_extension',
  'animation_events',
  '',
  'custom_hud',
  '--NumericUI',
  'scoreboard',
  '',
].join('\r\n');

test('解析：注释、禁用行、空行都能区分', () => {
  const entries = parseLoadOrder(SAMPLE);
  assert.equal(entries[0].kind, 'comment', '带空格的 -- 是注释');
  assert.equal(entries[1].kind, 'mod');
  assert.equal(entries[5].kind, 'mod');
  assert.equal(entries[5].name, 'NumericUI');
  assert.equal(entries[5].enabled, false);
  assert.equal(entries[3].kind, 'blank');
});

test('序列化：未改动的行逐字节一致（含 CRLF）', () => {
  const entries = parseLoadOrder(SAMPLE);
  const text = serializeLoadOrder(entries, detectEol(SAMPLE));
  assert.equal(text, SAMPLE);
  // 用 setEnabled 走一遍真实写路径，换行风格也不能变
  const viaEdit = setEnabled(SAMPLE, 'custom_hud', false).text;
  assert.ok(viaEdit.includes('\r\n'), '原本是 CRLF 就应保持 CRLF');
});

test('启用/禁用：只改 -- 前缀，不动位置', () => {
  const off = setEnabled(SAMPLE, 'custom_hud', false);
  assert.ok(off.changed);
  assert.ok(off.text.includes('\r\n--custom_hud\r\n'));
  const on = setEnabled(off.text, 'custom_hud', true);
  assert.ok(on.text.includes('\r\ncustom_hud\r\n'));
  assert.equal(listNames(on.text).join(','), 'settings_extension,animation_events,custom_hud,NumericUI,scoreboard');
});

test('启用/禁用：大小写不敏感，且不改写用户原本的大小写', () => {
  const r = setEnabled(SAMPLE, 'numericui', true);
  assert.ok(r.changed);
  assert.ok(r.text.includes('NumericUI'), '应保留用户写的 NumericUI');
  assert.ok(!r.text.includes('--NumericUI'));
});

test('追加：已存在时不重复写，末尾空行之前插入', () => {
  const dup = appendMod(SAMPLE, 'custom_hud');
  assert.equal(dup.changed, false);

  const add = appendMod(SAMPLE, 'more_try');
  assert.ok(add.changed);
  assert.ok(add.text.replace(/\r\n/g, '\n').endsWith('scoreboard\nmore_try\n'), '应插在结尾换行之前，不多出空行');
});

test('追加：指定位置时插到第 N 个模组之前', () => {
  const add = appendMod(SAMPLE, 'SoloPlay', 2);
  const names = listNames(add.text);
  assert.deepEqual(names, ['settings_extension', 'animation_events', 'SoloPlay', 'custom_hud', 'NumericUI', 'scoreboard']);
});

test('删除与移动：注释和空行不参与排序', () => {
  const moved = moveMod(SAMPLE, 'scoreboard', 0);
  assert.equal(listNames(moved.text)[0], 'scoreboard');
  assert.ok(moved.text.includes('-- 我自己整理的顺序，别删'), '用户注释必须保留');

  const byOne = moveModBy(SAMPLE, 'custom_hud', -1);
  assert.deepEqual(listNames(byOne.text).slice(0, 3), ['settings_extension', 'custom_hud', 'animation_events']);

  const removed = removeMod(SAMPLE, 'custom_hud');
  assert.ok(!listNames(removed.text).includes('custom_hud'));
});

test('安全模式：全部注释但保留注释与空行', () => {
  const r = disableAll(SAMPLE);
  assert.ok(r.changed);
  const entries = parseLoadOrder(r.text);
  assert.equal(entries.filter((e) => e.kind === 'mod' && e.enabled).length, 0);
  assert.equal(entries.filter((e) => e.kind === 'mod').length, 5);
  assert.ok(r.text.includes('-- 我自己整理的顺序，别删'));
});

test('校验：重复、缺文件夹、依赖顺序、未登记', () => {
  const text = ['scoreboard', 'settings_extension', 'scoreboard', 'ghost_mod', ''].join('\n');
  const entries = parseLoadOrder(text);
  const issues = checkOrder(entries, ['dmf', 'base', 'scoreboard', 'settings_extension'], { scoreboard: ['settings_extension'] });
  const codes = issues.map((i) => i.code);
  assert.ok(codes.includes('duplicate'));
  assert.ok(codes.includes('missing-folder'));
  assert.ok(codes.includes('order-violation'));

  const unlisted = findUnlisted(entries, ['dmf', 'base', 'scoreboard', 'settings_extension', 'custom_hud']);
  assert.deepEqual(unlisted.map((u) => u.name), ['custom_hud'], 'dmf / base 不该被报成「未登记」');
});

test('校验：dmf / base 出现在顺序文件里是 error，不是「未登记」', () => {
  const entries = parseLoadOrder(['dmf', 'BASE', 'Reconnect', ''].join('\n'));
  const issues = checkOrder(entries, ['dmf', 'base', 'Reconnect'], {});
  const reserved = issues.filter((i) => i.code === 'reserved-folder');
  assert.deepEqual(reserved.map((i) => i.name), ['dmf', 'BASE']);
  assert.ok(reserved.every((i) => i.level === 'error'), '游戏起不来的问题不能只是 warn');
  assert.match(reserved[0].message, /启动失败/);
});

test('校验：依赖顺序正确时不报错', () => {
  const entries = parseLoadOrder(['settings_extension', 'scoreboard', ''].join('\n'));
  const issues = checkOrder(entries, ['settings_extension', 'scoreboard'], { scoreboard: ['settings_extension'] });
  assert.equal(issues.length, 0);
});

test('压缩包：剥掉多套的一层，识别 .mod', () => {
  const zip = zipSync({
    'HavocEnemyDirector/HavocEnemyDirector/HavocEnemyDirector.mod': strToU8('return { name = "HavocEnemyDirector", version = "1.6.0" }'),
    'HavocEnemyDirector/HavocEnemyDirector/scripts/main.lua': strToU8('-- lua'),
  });
  const plan = planInstall(zip, 'HavocEnemyDirector-1268-1-6-0.zip');
  assert.equal(plan.ok, true);
  assert.equal(plan.wrapper, 'HavocEnemyDirector');
  assert.equal(plan.modRoot, 'HavocEnemyDirector');
  assert.equal(plan.hasModFile, true);
  assert.deepEqual(
    plan.files.map((f) => f.targetPath).sort(),
    ['HavocEnemyDirector/HavocEnemyDirector.mod', 'HavocEnemyDirector/scripts/main.lua'],
  );
});

test('压缩包：正常结构不剥层', () => {
  const zip = zipSync({
    'NumericUI/NumericUI.mod': strToU8('return { name = "Numeric UI" }'),
    'NumericUI/scripts/numeric_ui.lua': strToU8('-- lua'),
  });
  const plan = planInstall(zip, 'NumericUI.zip');
  assert.equal(plan.wrapper, null);
  assert.equal(plan.modRoot, 'NumericUI');
});

test('压缩包：路径穿越必须被拦住', () => {
  assert.equal(isUnsafePath('../evil.dll'), true);
  assert.equal(isUnsafePath('a/../../evil.dll'), true);
  assert.equal(isUnsafePath('C:/Windows/evil.dll'), true);
  assert.equal(isUnsafePath('/etc/passwd'), true);
  assert.equal(isUnsafePath('mods/dmf/dmf.mod'), false);

  const zip = zipSync({ 'a/../../evil.txt': strToU8('x'), 'a/ok.txt': strToU8('y') });
  const plan = planInstall(zip, 'evil.zip');
  assert.equal(plan.ok, false);
  assert.equal(plan.unsafe.length, 1);
});

test('落盘路径必须在 mods 目录内', () => {
  assert.doesNotThrow(() => assertInside('C:/games/DARKTIDE/mods', 'C:/games/DARKTIDE/mods/dmf/dmf.mod'));
  assert.throws(() => assertInside('C:/games/DARKTIDE/mods', 'C:/games/DARKTIDE/bundle/x.patch_999'));
  assert.throws(() => assertInside('C:/games/DARKTIDE/mods', 'C:/games/DARKTIDE/mods2/x'));
});

test('有道签名：input 规则与 64 位十六进制', () => {
  assert.equal(inputFor('short'), 'short');
  const long = 'This mod adds a scoreboard to the mission end screen.';
  assert.equal(inputFor(long), long.slice(0, 10) + long.length + long.slice(-10));

  const sign = makeSign('7f2c9d3a8b1e4f60', long, 'salt-uuid', '1700000000', 'secret');
  assert.match(sign, /^[0-9a-f]{64}$/);
  // 同样入参必须得到同样签名，否则没法复现线上问题
  assert.equal(sign, makeSign('7f2c9d3a8b1e4f60', long, 'salt-uuid', '1700000000', 'secret'));
  // 任一入参变化都要改变签名
  assert.notEqual(sign, makeSign('7f2c9d3a8b1e4f60', long, 'salt-uuid', '1700000001', 'secret'));
});

test('分段：不超过上限且不丢内容', () => {
  const para = '这是一段很长的模组说明。'.repeat(60);
  const text = [para, para, para].join('\n\n');
  const chunks = splitForTranslate(text, 500);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((c) => c.length <= 500), '每段都不能超限');
  const joined = chunks.join('').replace(/\s/g, '');
  assert.equal(joined, text.replace(/\s/g, ''), '拼接后不能丢字');
});

test('缓存键：同文本同目标语言稳定，换语言变化', () => {
  assert.equal(cacheKey('hello', 'zh-CHS'), cacheKey('hello', 'zh-CHS'));
  assert.notEqual(cacheKey('hello', 'zh-CHS'), cacheKey('hello', 'ja'));
});

test('翻译：缺密钥时直接给出可读原因，不发请求', async () => {
  const r = await translateText({ appKey: '', appSecret: '', q: 'hello' });
  assert.equal(r.ok, false);
  assert.match(r.message ?? '', /应用 ID/);
});

test('翻译：错误码映射成人话', async () => {
  const fakeFetch = (async () => new Response(JSON.stringify({ errorCode: '202' }), { status: 200 })) as unknown as typeof fetch;
  const r = await translateText({ appKey: 'k', appSecret: 's', q: 'hello', fetchImpl: fakeFetch });
  assert.equal(r.ok, false);
  assert.equal(r.errorCode, '202');
  assert.match(r.message ?? '', /签名/);
});

test('翻译：成功路径返回译文', async () => {
  const fakeFetch = (async () => new Response(JSON.stringify({ errorCode: '0', translation: ['你好'] }), { status: 200 })) as unknown as typeof fetch;
  const r = await translateText({ appKey: 'k', appSecret: 's', q: 'hello', fetchImpl: fakeFetch });
  assert.equal(r.ok, true);
  assert.equal(r.translation, '你好');
});

function listNames(text: string): string[] {
  return parseLoadOrder(text).filter((e) => e.kind === 'mod').map((e) => e.name);
}

/* ---------------- 批量启停 ---------------- */

test('批量禁用：一次改多个，只写一次文本', () => {
  const r = setEnabledMany(SAMPLE, ['custom_hud', 'scoreboard'], false);
  assert.ok(r.changed);
  assert.deepEqual(r.changedNames.sort(), ['custom_hud', 'scoreboard']);
  assert.deepEqual(r.missing, []);
  assert.ok(r.text.includes('--custom_hud'));
  assert.ok(r.text.includes('--scoreboard'));
  // 顺序与注释一个字都不能动
  assert.equal(listNames(r.text).join(','), 'settings_extension,animation_events,custom_hud,NumericUI,scoreboard');
  assert.ok(r.text.startsWith('-- 我自己整理的顺序，别删'));
});

test('批量启用：大小写不敏感，回报用文件里的写法', () => {
  const r = setEnabledMany(SAMPLE, ['numericui', 'settings_extension'], true);
  assert.ok(r.changed);
  assert.deepEqual(r.changedNames, ['NumericUI'], 'NumericUI 从禁用变启用，settings_extension 本来就启用');
  assert.ok(!r.text.includes('--NumericUI'));
});

test('批量启停：不在顺序文件里的名字进 missing，不假装改了', () => {
  const r = setEnabledMany(SAMPLE, ['custom_hud', 'nope_mod'], false);
  assert.deepEqual(r.missing, ['nope_mod']);
  assert.deepEqual(r.changedNames, ['custom_hud']);
  assert.ok(r.changed);
});

test('批量启停：全都不在顺序文件里时不改文本并给出原因', () => {
  const r = setEnabledMany(SAMPLE, ['a', 'b'], false);
  assert.equal(r.changed, false);
  assert.equal(r.text, SAMPLE);
  assert.equal(r.missing.length, 2);
  assert.equal(r.reason, '选中的模组都不在加载顺序里');
});

test('批量启停：状态本来就正确的算无变化，重复名字只算一次', () => {
  const same = setEnabledMany(SAMPLE, ['custom_hud', 'CUSTOM_HUD'], true);
  assert.equal(same.changed, false);
  assert.equal(same.reason, '状态没有需要改的');
  assert.ok(!same.missing.length, '自定义点名不该被当成缺失');
});
