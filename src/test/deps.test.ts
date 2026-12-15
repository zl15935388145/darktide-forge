/**
 * 依赖解析与体检的回归测试。
 *
 * 守两件事：解析不能被注释骗（作者经常把依赖注释掉），体检不能把正常的装法报成错。
 * 所有用例都是纯字符串 / 纯数据，不碰真实磁盘。
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkDependencies, dependencyMapOf, parseModDependencies, stripLuaComments } from '../core/deps.ts';
import { findUnlisted, parseLoadOrder } from '../core/loadOrder.ts';
import type { InstalledMod } from '../core/types.ts';

/** 造一个够用的模组对象：默认已安装、已启用、按传入位次登记 */
function mod(folder: string, patch: Partial<InstalledMod> = {}): InstalledMod {
  return {
    folder,
    path: `C:/game/mods/${folder}`,
    name: folder,
    version: null,
    author: null,
    description: null,
    homepage: null,
    hasModFile: true,
    fileCount: 1,
    bytes: 1,
    enabled: true,
    orderIndex: 1,
    requires: [],
    loadAfter: [],
    loadBefore: [],
    ...patch,
  };
}

const FULL_MOD = `return {
  run = function()
    local x = new_mod("custom_hud", {})
  end,
  load_after = {
    "animation_events",
    "scoreboard",
  },
  require = { "dmf" },
  load_before = { "NumericUI" },
  version = "1.2.3",
}`;

test('解析：require / load_after / load_before 三个表都能取到', () => {
  const deps = parseModDependencies(FULL_MOD);
  assert.deepEqual(deps.requires, ['dmf']);
  assert.deepEqual(deps.loadAfter, ['animation_events', 'scoreboard']);
  assert.deepEqual(deps.loadBefore, ['NumericUI']);
});

test('解析：注释掉的依赖不算，块注释同样跳过', () => {
  const source = `return {
    require = {
      "dmf",
      -- "not_installed_mod",
      --[[ "also_ignored", ]]
    },
    load_after = {
      --[==[ "nope" ]==]
      "animation_events",
    },
  }`;
  const deps = parseModDependencies(source);
  assert.deepEqual(deps.requires, ['dmf']);
  assert.deepEqual(deps.loadAfter, ['animation_events']);
});

test('解析：字符串里的 -- 与花括号不当作注释或表', () => {
  const source = `return {
    description = "use -- to comment, and { braces } are fine",
    require = { "dmf" },
  }`;
  const deps = parseModDependencies(source);
  assert.deepEqual(deps.requires, ['dmf']);

  // 注释符被吞掉的话，description 里那半截会漏进后面的解析
  const stripped = stripLuaComments(source);
  assert.match(stripped, /use -- to comment/);
});

test('解析：单引号、紧凑写法、去重与非法名过滤', () => {
  const source = `return {
    require={"dmf",'Dmf',"../evil","a/b","   ",dmf_var},
  }`;
  const deps = parseModDependencies(source);
  // 大小写不同的重复项合并成一个，路径样式的名字被丢掉
  assert.deepEqual(deps.requires, ['dmf']);
});

test('解析：没有依赖声明时返回三个空数组', () => {
  const deps = parseModDependencies('return { run = function() end }');
  assert.deepEqual(deps, { requires: [], loadAfter: [], loadBefore: [] });
  assert.deepEqual(parseModDependencies(''), { requires: [], loadAfter: [], loadBefore: [] });
});

test('解析：require 后面跟括号调用（Lua 全局函数）不会误判成表', () => {
  const source = `return {
    run = function()
      require("some_lib")
    end,
  }`;
  assert.deepEqual(parseModDependencies(source).requires, []);
});

test('依赖表：require 与 load_after 合并成「必须排在前面」的清单', () => {
  const map = dependencyMapOf([
    mod('custom_hud', { requires: ['dmf'], loadAfter: ['animation_events', 'dmf'] }),
    mod('dmf'),
    mod('animation_events', { loadBefore: ['custom_hud'] }),
  ]);
  assert.deepEqual(map.custom_hud, ['dmf', 'animation_events']);
  // 只写了 load_before 的模组不进表：那张表描述的是别人的位置
  assert.equal(map.animation_events, undefined);
});

test('体检：require 缺失报 error，装了但禁用报 error', () => {
  const mods = [
    mod('custom_hud', { requires: ['dmf', 'animation_events'], orderIndex: 2 }),
    mod('animation_events', { enabled: false, orderIndex: 3 }),
  ];
  const problems = checkDependencies(mods);
  const codes = problems.map((p) => `${p.code}:${p.dep}`);
  assert.ok(codes.includes('missing-require:dmf'));
  assert.ok(codes.includes('disabled-require:animation_events'));
  assert.ok(problems.every((p) => p.level === 'error'));
});

test('体检：依赖排在使用者后面报错序，排前面则安静', () => {
  const bad = checkDependencies([
    mod('custom_hud', { requires: ['dmf'], orderIndex: 2 }),
    mod('dmf', { orderIndex: 5 }),
  ]);
  assert.equal(bad.length, 1);
  assert.equal(bad[0].code, 'order-violation');
  assert.equal(bad[0].mod, 'custom_hud');
  assert.equal(bad[0].dep, 'dmf');

  const good = checkDependencies([
    mod('dmf', { orderIndex: 1 }),
    mod('custom_hud', { requires: ['dmf'], orderIndex: 2 }),
  ]);
  assert.deepEqual(good, []);
});

test('体检：load_after 的目标没装只是 warn，不禁用时不报错序', () => {
  const problems = checkDependencies([
    mod('scoreboard', { loadAfter: ['animation_events'], orderIndex: 1 }),
    mod('animation_events', { enabled: false, orderIndex: 2 }),
  ]);
  const codes = problems.map((p) => p.code);
  assert.ok(codes.includes('load-after-missing') === false, '目录存在时不该报缺失');
  // 目标被禁用，谈不上加载顺序，只应该由 require 那一侧负责提示
  assert.equal(problems.filter((p) => p.code === 'order-violation').length, 0);
});

test('体检：互相 require 报环，且只报一次', () => {
  const problems = checkDependencies([
    mod('alpha', { requires: ['beta'], orderIndex: 1 }),
    mod('beta', { requires: ['alpha'], orderIndex: 2 }),
  ]);
  const cycles = problems.filter((p) => p.code === 'require-cycle');
  assert.equal(cycles.length, 1, '同一对模组只报一条');
  assert.equal(cycles[0].level, 'error');
});

test('体检：三元环只报顺序问题一条不报，环提示整体给出', () => {
  const problems = checkDependencies([
    mod('a_lib', { requires: ['b_lib'], orderIndex: 1 }),
    mod('b_lib', { requires: ['c_lib'], orderIndex: 2 }),
    mod('c_lib', { requires: ['a_lib'], orderIndex: 3 }),
  ]);
  const codes = problems.map((p) => p.code);
  assert.ok(codes.includes('require-cycle'), '三元环要报出来');
  assert.equal(codes.filter((c) => c === 'order-violation').length, 0, '环内的先后不可能满足，不该再提示错序');
});

test('体检：未登记的模组不参与先后比较，不会误报错序', () => {
  const problems = checkDependencies([
    mod('custom_hud', { requires: ['dmf'], orderIndex: null }),
    mod('dmf', { orderIndex: 1 }),
  ]);
  assert.deepEqual(problems, []);
});

test('顺序文件：base 目录不提示「未登记」，其他目录照常提示', () => {
  const entries = parseLoadOrder('true_level\r\n');
  const issues = findUnlisted(entries, ['base', 'true_level', 'MiddleEarthWeapons']);
  assert.deepEqual(issues.map((i) => i.name), ['MiddleEarthWeapons']);
});

test('顺序文件：DML 官方模板里的说明句不会被当成被禁用的模组', () => {
  // 这是 DML 自带 mod_load_order.txt 的开头几行，真实用户文件里就有
  const template = [
    '-- ################################################################',
    '-- Enter user mod names below, separated by line.',
    '--Order in the list determines the order in which mods are loaded.',
    '-- Do not rename a mod\'s folders.',
    "-- You do not need to include 'base' or 'dmf' mod folders.",
    '-- ################################################################',
    'true_level',
    '--dmf',
    '--自定义模组',
    '-- 中文说明没标点也算注释',
  ].join('\r\n');

  const entries = parseLoadOrder(template);
  const mods = entries.filter((e) => e.kind === 'mod');
  assert.deepEqual(
    mods.map((m) => `${m.name}:${m.enabled}`),
    ['true_level:true', 'dmf:false', '自定义模组:false'],
    '整句说明是注释，--dmf 与中文名的禁用行仍然是模组',
  );
});