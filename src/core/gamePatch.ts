/**
 * 模组总开关与启动游戏。
 *
 * 暗潮的 mod 生效靠的是「给 bundle 打补丁」：DML 自带的 `tools/dtkit-patch.exe` 会把
 * `bundle/bundle_database.data` 换成带 mod 入口的版本，同时留下一份 `.bak` 和
 * `bundle/<hash>.patch_999`。所以「模组开没开」不是应用自己的一个布尔值，而是磁盘上的事实 ——
 * 用户在资源管理器里双击过 `toggle_darktide_mods.bat`、或者 Steam 校验过文件，
 * 这个状态都会变，界面必须跟着磁盘走，不能自己记一个。
 *
 * 这里只做纯计算：该不该动手、动哪一步、失败该说什么。真正的文件操作在主进程里。
 */

/** 想做的动作：打补丁 / 撤补丁 / 什么都不用做 */
export type ModToggleAction = 'patch' | 'unpatch' | 'none';

export interface ModTogglePlan {
  ok: boolean;
  action: ModToggleAction;
  /** 不用动手时说明为什么；做不了时说明卡在哪 */
  message: string | null;
}

export interface ModToggleInput {
  /** 用户期望的状态：true = 模组开 */
  target: boolean;
  /** 磁盘上的真实状态：bundle 里有没有 .patch_ 文件 */
  patched: boolean;
  /** 找不找得到 dtkit-patch 可执行文件 */
  hasTool: boolean;
  /** 游戏根目录有没有 toggle_darktide_mods.bat（DML 装全的标志之一） */
  hasToggleScript: boolean;
  /** 游戏进程是否在运行 */
  running: boolean;
}

/**
 * 决定要不要动手。
 *
 * 顺序是有讲究的：
 * 1. 先比状态 —— 已经是目标状态就直接返回，绝不重复 patch（dtkit-patch 的 toggle 是
 *    翻转语义，多执行一次就把用户刚打开的东西关回去了）；
 * 2. 再拦「游戏正在运行」—— 补丁改的是游戏启动时读的数据文件，游戏开着改可能写坏，
 *    而且改完不重启也不生效，用户会以为开关没反应；
 * 3. 最后查工具齐不齐，缺哪个说哪个，别让用户对着一句「失败」猜。
 */
export function planModToggle(input: ModToggleInput): ModTogglePlan {
  const { target, patched, hasTool, hasToggleScript, running } = input;

  if (target === patched) {
    return {
      ok: true,
      action: 'none',
      message: target ? '模组已经是启用状态，不用再打一次补丁' : '模组已经是关闭状态',
    };
  }
  if (running) {
    return {
      ok: false,
      action: 'none',
      message: '游戏正在运行，先完全退出再切换（补丁改的是游戏启动时读的数据文件）',
    };
  }
  if (!hasToggleScript) {
    return {
      ok: false,
      action: 'none',
      message: '游戏根目录没有 toggle_darktide_mods.bat，DML 装得不完整，先重新装一遍 DML',
    };
  }
  if (!hasTool) {
    return {
      ok: false,
      action: 'none',
      message: '找不到 tools/dtkit-patch.exe，没法改补丁状态（重装 DML 会把 tools 目录补回来）',
    };
  }
  return { ok: true, action: target ? 'patch' : 'unpatch', message: null };
}

/**
 * dtkit-patch 的参数。
 *
 * 用 `--patch` / `--unpatch` 而不是 `--toggle`：toggle 是「翻转」，一旦界面上的状态判断
 * 和磁盘差了一步（比如用户在外部又双击过 bat），toggle 就会反向操作；显式指定意图最多是
 * 「没变化」，不会把游戏改坏。
 */
export function dtkitPatchArgs(action: 'patch' | 'unpatch', bundleDir: string): string[] {
  return [action === 'patch' ? '--patch' : '--unpatch', bundleDir];
}

/** 工具可能放在这几个位置（正式版在 tools/ 下，早期解压方式会漏掉目录层级） */
export const PATCH_TOOL_CANDIDATES = [
  'tools/dtkit-patch.exe',
  'tools/dtkit-patch',
  'dtkit-patch.exe',
  'dtkit-patch',
];

/**
 * 从 `binaries/steam_appid.txt` 里读 Steam 编号。
 * 这文件就一行数字（本机是 1361210）。读不到或者不是纯数字就返回 null，
 * 由调用方退回「直接启动 exe」—— 宁可少一层 Steam 包装，也不要拼出一个打不开的链接。
 */
export function parseSteamAppId(raw: string | null): string | null {
  const text = (raw ?? '').trim();
  return /^\d{3,10}$/.test(text) ? text : null;
}

/** Steam 的启动链接；交给 Steam 客户端能带上云存档、成就那套东西 */
export function steamLaunchUrl(appId: string): string {
  return `steam://rungameid/${appId}`;
}

/**
 * 「跳过启动器」时自己给 Darktide.exe 带的参数。
 *
 * 暗潮的启动器本身只是把这几项转给游戏：bundle 目录、ini 位置、两个后端地址。
 * 直接起 exe 并补上同样的参数，就等于跳过那一步（社区一直这么绕，等价于在 Steam
 * 启动选项里写 `<game>/binaries/Darktide.exe --bundle-dir ../bundle ...`）。
 *
 * 三条约束：
 * - `../bundle` 是相对路径，spawn 时工作目录必须是 binaries，否则游戏找不到资源；
 * - 不碰任何文件、不改 Steam 配置，Steam 客户端仍要在运行（在线服务要它）；
 * - 游戏大版本更新后参数可能变，失效就让用户取消这个勾、走普通启动。
 */
export const SKIP_LAUNCHER_ARGS = [
  '--bundle-dir',
  '../bundle',
  '--ini',
  'settings',
  '--backend-auth-service-url',
  'https://bsp-auth-prod.atoma.cloud',
  '--backend-title-service-url',
  'https://bsp-td-prod.atoma.cloud',
];