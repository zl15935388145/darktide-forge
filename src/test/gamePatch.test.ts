/**
 * 模组总开关的判定逻辑。
 *
 * 这块最容易出错的地方不是「能不能打补丁」，而是「该不该打」：
 * 多执行一次就反向操作（toggle 语义）、游戏开着时改游戏数据文件、
 * 工具缺了却先告诉用户成功了。下面每条用例对应一种真实故障。
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { dtkitPatchArgs, parseSteamAppId, PATCH_TOOL_CANDIDATES, planGameLaunch, planModToggle, SKIP_LAUNCHER_ARGS, steamLaunchUrl, tasklistShowsGame } from '../core/gamePatch.ts';
import type { ModToggleInput } from '../core/gamePatch.ts';

const base: ModToggleInput = {
  target: true,
  patched: false,
  hasTool: true,
  hasToggleScript: true,
  running: false,
};

test('总开关：状态已经是目标值就什么都不做', () => {
  const on = planModToggle({ ...base, target: true, patched: true });
  assert.equal(on.ok, true);
  assert.equal(on.action, 'none');
  assert.match(on.message ?? '', /已经是启用/);

  const off = planModToggle({ ...base, target: false, patched: false });
  assert.equal(off.ok, true);
  assert.equal(off.action, 'none');
  assert.match(off.message ?? '', /已经是关闭/);
});

test('总开关：游戏在跑时拒绝，并说清为什么要先退出', () => {
  const plan = planModToggle({ ...base, running: true });
  assert.equal(plan.ok, false);
  assert.equal(plan.action, 'none');
  assert.match(plan.message ?? '', /游戏正在运行/);
});

test('总开关：DML 装不全（缺 toggle 脚本 / 缺工具）时分别报出来', () => {
  const noScript = planModToggle({ ...base, hasToggleScript: false });
  assert.equal(noScript.ok, false);
  assert.match(noScript.message ?? '', /toggle_darktide_mods\.bat/);

  const noTool = planModToggle({ ...base, hasTool: false });
  assert.equal(noTool.ok, false);
  assert.match(noTool.message ?? '', /dtkit-patch/);
});

test('总开关：打开走 patch、关闭走 unpatch，都不是 toggle', () => {
  const on = planModToggle({ ...base, target: true, patched: false });
  assert.equal(on.ok, true);
  assert.equal(on.action, 'patch');

  const off = planModToggle({ ...base, target: false, patched: true });
  assert.equal(off.ok, true);
  assert.equal(off.action, 'unpatch');

  assert.deepEqual(dtkitPatchArgs('patch', 'D:/game/bundle'), ['--patch', 'D:/game/bundle']);
  assert.deepEqual(dtkitPatchArgs('unpatch', 'D:/game/bundle'), ['--unpatch', 'D:/game/bundle']);
  assert.ok(
    dtkitPatchArgs('patch', 'b').every((arg) => !arg.includes('toggle')),
    '显式指定意图，绝不能用翻转语义',
  );
});

test('总开关：状态一致时即使工具缺失也不报错（没什么要做的）', () => {
  const plan = planModToggle({ ...base, target: true, patched: true, hasTool: false, hasToggleScript: false });
  assert.equal(plan.ok, true);
  assert.equal(plan.action, 'none');
});

test('Steam 编号：只认纯数字，读不到就交给直启', () => {
  assert.equal(parseSteamAppId('1361210\n'), '1361210');
  assert.equal(parseSteamAppId('  1361210  '), '1361210');
  assert.equal(parseSteamAppId(null), null);
  assert.equal(parseSteamAppId(''), null);
  assert.equal(parseSteamAppId('steam_appid'), null);
  assert.equal(parseSteamAppId('12'), null, '太短的不当编号');
});

test('启动链接与工具候选路径', () => {
  assert.equal(steamLaunchUrl('1361210'), 'steam://rungameid/1361210');
  assert.equal(PATCH_TOOL_CANDIDATES[0], 'tools/dtkit-patch.exe');
  assert.ok(PATCH_TOOL_CANDIDATES.includes('tools/dtkit-patch'), '有的安装没有 .exe 后缀');
});

test('启动分支：勾选才直启 exe，没勾选绝不能在读不到 appId 时退回直启', () => {
  assert.equal(planGameLaunch({ skipLauncher: true, appId: '1361210' }), 'direct-exe');
  assert.equal(planGameLaunch({ skipLauncher: true, appId: null }), 'direct-exe');
  assert.equal(planGameLaunch({ skipLauncher: false, appId: '1361210' }), 'steam');
  assert.equal(planGameLaunch({ skipLauncher: false, appId: null }), 'launcher');
});

test('跳过启动器：参数与暗潮启动器实际传的一致，不硬编码后端地址', () => {
  // 暗潮启动器日志里的 Arguments 就是这四项；多写或少写都会偏离官方启动路径
  assert.deepEqual(SKIP_LAUNCHER_ARGS, [
    '-eac-untrusted',
    '--bundle-dir',
    '../bundle',
    '--ini',
    'settings',
  ]);
  assert.ok(SKIP_LAUNCHER_ARGS.every((arg) => arg.length > 0), '不允许有空串');
  // 后端地址必须交给游戏自带的 Service Discovery：写死旧地址会锁住环境并导致登录 500
  assert.ok(
    SKIP_LAUNCHER_ARGS.every((arg) => !arg.startsWith('--backend-')),
    '不要再传 --backend-*-service-url',
  );
});

test('进程检测：只认行首真正的 Darktide.exe，不被提示文案或相似进程名骗到', () => {
  assert.equal(tasklistShowsGame('Darktide.exe                  14280 Console                    1    612,345 K\n'), true);
  assert.equal(tasklistShowsGame('"Darktide.exe","14280","Console","1","612,345 K"\n'), true);
  assert.equal(
    tasklistShowsGame('INFO: No tasks are running which match the specified criteria.\n'),
    false,
  );
  assert.equal(tasklistShowsGame('信息: 没有运行的任务匹配指定标准。\n'), false);
  assert.equal(tasklistShowsGame('NotDarktide.exe               1234 Console                    1    10,000 K\n'), false);
  assert.equal(tasklistShowsGame('tasklist.exe                  1234 Console                    1    10,000 K\n'), false);
  assert.equal(tasklistShowsGame(''), false);
});