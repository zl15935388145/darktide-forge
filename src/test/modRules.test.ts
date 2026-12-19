/**
 * 社区规则表：过时 / 互斥 / 必装 / 前置。
 *
 * 这一组测试的目的不是「证明规则表内容对」，而是钉住几处一旦写错就会误导用户的行为：
 * 大小写、只算启用态、dmf 永远第一、坏数据不炸。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  activeRules,
  EMPTY_RULES,
  mandatoryHead,
  orderPairs,
  parseRules,
  ruleFindings,
  rulesLoaded,
  setActiveRules,
  type DarktideRules,
} from '../core/modRules.ts';

const RULES: DarktideRules = {
  version: 'test',
  obsolete_mods: ['OldMod', 'dead_hud'],
  mandatory_order: ['Reconnect', 'ErrorTracker'],
  load_order: [{ before: 'ChatBlock', after: ['hybrid_sprint', 'guarantee_special_action'] }],
  incompatible_pairs: [{ mod1: 'Ammonia', mod2: 'i_need_ammo', text: '冲突：Ammonia ⚔ I need ammo。' }],
  dependencies: [{ required: 'animation_events', url: 'https://n/21', dependents: ['what_stats'] }],
};

test('程序不自带规则数据：默认是空表，导入前一切照旧能跑', () => {
  setActiveRules(null);
  assert.equal(rulesLoaded(), false);
  assert.equal(activeRules().version, '0');
  assert.deepEqual(activeRules().obsolete_mods, []);
  // 空表下查问题不应该炸，也不应该编出问题
  const found = ruleFindings(activeRules(), ['Any'], [], ['Any']);
  assert.deepEqual(found.obsolete, []);
  assert.deepEqual(found.conflicts, []);
});

test('上游那份 JSON 的结构能被 parseRules 直接吃下', () => {
  // 取自上游 4.x 的键名与取值形状（数组 / 字符串 / 对象），字段名不许改
  const raw = {
    version: '4.0.0',
    obsolete_mods: ['a_mod', 'b_mod', 'c_mod'],
    mandatory_order: ['Reconnect', 'ErrorTracker'],
    load_order: [{ before: 'ChatBlock', after: ['hybrid_sprint'] }],
    incompatible_pairs: [{ mod1: 'Ammonia', mod2: 'i_need_ammo' }],
    dependencies: [{ required: 'animation_events', url: 'https://n/21', dependents: ['what_stats'] }],
  };
  const parsed = parseRules(raw);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const rules = parsed.rules;
  assert.equal(rules.version, '4.0.0');
  assert.equal(rules.obsolete_mods.length, 3);
  assert.equal(rules.mandatory_order.length, 2);
  assert.equal(rules.load_order.length, 1);
  assert.equal(rules.incompatible_pairs.length, 1);
  assert.equal(rules.dependencies.length, 1);
});

test('导入后的表能被设成当前表，清掉后回到空表', () => {
  const parsed = parseRules({ version: '9.9.9', obsolete_mods: ['x'] });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  setActiveRules(parsed.rules);
  assert.equal(rulesLoaded(), true);
  assert.equal(activeRules().version, '9.9.9');
  setActiveRules(null);
  assert.equal(activeRules().version, EMPTY_RULES.version);
});

test('过时模组：只报已安装且启用着的，大小写不敏感；禁用或未安装不报', () => {
  const found = ruleFindings(RULES, ['oldmod', 'Clock'], ['oldmod', 'Clock'], ['oldmod', 'Clock']);
  assert.deepEqual(found.obsolete, ['oldmod']);

  // 禁用了就不再算问题：点「全部禁用」后这条提示必须消失
  const disabled = ruleFindings(RULES, ['oldmod', 'Clock'], ['oldmod', 'Clock'], ['Clock']);
  assert.deepEqual(disabled.obsolete, []);
});

test('互斥只在两个都启用时才报；一个禁用就不报', () => {
  const both = ruleFindings(RULES, ['Ammonia', 'i_need_ammo'], [], ['Ammonia', 'i_need_ammo']);
  assert.equal(both.conflicts.length, 1);
  assert.equal(both.conflicts[0].text, '冲突：Ammonia ⚔ I need ammo。');

  const oneOff = ruleFindings(RULES, ['Ammonia', 'i_need_ammo'], [], ['Ammonia']);
  assert.equal(oneOff.conflicts.length, 0);
});

test('同一对冲突在规则表里写两遍也只报一次', () => {
  const rules: DarktideRules = {
    ...RULES,
    incompatible_pairs: [
      { mod1: 'A', mod2: 'B' },
      { mod1: 'b', mod2: 'a' },
    ],
  };
  const found = ruleFindings(rules, ['A', 'B'], [], ['A', 'B']);
  assert.equal(found.conflicts.length, 1);
  // 没有自带文案时现场拼一句，界面不能出现空行
  assert.ok(found.conflicts[0].text.includes('A'));
});

test('必装依赖：只有依赖方已启用才提醒', () => {
  const on = ruleFindings(RULES, ['what_stats'], [], ['what_stats']);
  assert.equal(on.missingRequired.length, 1);
  assert.equal(on.missingRequired[0].required, 'animation_events');
  assert.deepEqual(on.missingRequired[0].usedBy, ['what_stats']);

  // 依赖方没启用 → 不提醒，避免「装了一堆用不上的模组」时满屏红
  const off = ruleFindings(RULES, ['what_stats'], [], []);
  assert.equal(off.missingRequired.length, 0);

  // 必装的东西已经装上 → 也不提醒
  const installed = ruleFindings(RULES, ['what_stats', 'animation_events'], [], ['what_stats', 'animation_events']);
  assert.equal(installed.missingRequired.length, 0);
});

test('必装前置：被插到后面才报，排在最前面时安静', () => {
  const good = ruleFindings(RULES, ['Reconnect', 'ErrorTracker', 'Clock'], ['Reconnect', 'ErrorTracker', 'Clock'], []);
  assert.deepEqual(good.mandatoryNotFirst, []);

  const bad = ruleFindings(RULES, ['Clock', 'Reconnect', 'ErrorTracker'], ['Clock', 'Reconnect', 'ErrorTracker'], []);
  assert.deepEqual(bad.mandatoryNotFirst, ['Reconnect', 'ErrorTracker']);
});

test('必装前置：dmf 排在最先不算违规', () => {
  // dmf 不在规则表里，但它永远该在第一；排在它后面的 mandatory 是正常状态
  const found = ruleFindings(
    RULES,
    ['dmf', 'Reconnect', 'ErrorTracker', 'Clock'],
    ['dmf', 'Reconnect', 'ErrorTracker', 'Clock'],
    [],
  );
  assert.deepEqual(found.mandatoryNotFirst, []);
});

test('mandatoryHead 不含 dmf（它不进顺序文件），规则表里的先后保持', () => {
  // dmf 由 DML 自己加载，顺序文件里写它会让游戏起不来，所以「钉最前」的名单里不能有它
  const head = mandatoryHead(RULES, ['Clock', 'ErrorTracker', 'dmf', 'Reconnect']);
  assert.deepEqual(head, ['Reconnect', 'ErrorTracker']);

  const noDmf = mandatoryHead(RULES, ['Clock', 'Reconnect']);
  assert.deepEqual(noDmf, ['Reconnect']);
});

test('orderPairs 把一条规则展开成多条边', () => {
  const pairs = orderPairs(RULES);
  assert.deepEqual(pairs, [
    { before: 'ChatBlock', after: 'hybrid_sprint' },
    { before: 'ChatBlock', after: 'guarantee_special_action' },
  ]);
});

test('parseRules 遇到坏数据返回失败而不是抛异常', () => {
  assert.equal(parseRules(null).ok, false);
  assert.equal(parseRules({ version: '' }).ok, false);
  assert.equal(parseRules({ version: '1' }).ok, true);

  // 字段类型不对时退化成空数组，不让整张表作废
  const parsed = parseRules({
    version: '2',
    obsolete_mods: 'not-an-array',
    load_order: [{ before: 'A', after: 'oops' }, { after: ['B'] }, { before: 'C', after: ['D'] }],
    incompatible_pairs: [{ mod1: 'X' }, { mod1: 'Y', mod2: 'Z' }],
  });
  assert.ok(parsed.ok);
  if (parsed.ok) {
    assert.deepEqual(parsed.rules.obsolete_mods, []);
    assert.deepEqual(parsed.rules.load_order, [
      // after 是脏的 → 退化成空数组，但 before 有效，这条约束仍然保留
      { before: 'A', after: [] },
      { before: 'C', after: ['D'] },
    ]);
    assert.deepEqual(parsed.rules.incompatible_pairs, [{ mod1: 'Y', mod2: 'Z', type: undefined, text: undefined }]);
  }
});