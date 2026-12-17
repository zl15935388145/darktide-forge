/**
 * 判断一个目录像不像《战锤 40K：暗潮》的安装目录。
 *
 * 为什么需要它：游戏目录选错的时候，本程序绝大部分界面看起来都很正常 ——
 * 已安装页是空的、发现页照常能搜、设置页也照常显示那条路径。真正炸的地方在后面：
 * 打 bundle 补丁找不到 bundle、DML 的 toggle_darktide_mods.bat 双击就报错、
 * 启动游戏找不到 binaries/Darktide.exe。等用户撞到这些错误时，已经离「选错目录」很远了。
 *
 * 判定只认游戏自己才有的东西，不认 mods 目录 —— mods 是任何人、任何工具都能新建的，
 * 拿它当判据等于没判。
 */
import { stat } from 'node:fs/promises';
import { join } from 'node:path';

/** 三条强特征：命中任意一条就算「像」 */
const GAME_MARKERS = [
  // 主体可执行文件（Steam / Xbox 版都在这里）
  ['binaries', 'Darktide.exe'],
  // 游戏资源清单：打 mod 补丁动的就是它，普通文件夹不会有这个
  ['bundle', 'bundle_database.data'],
  // Steam 版自带的启动器
  ['launcher', 'Launcher.exe'],
] as const;

export interface GameDirCheck {
  /** 命中强特征：可以认为是真的游戏目录 */
  ok: boolean;
  /** 命中的特征（相对路径），给日志与提示用 */
  hits: string[];
}

/**
 * 检测目录。不抛异常：读不了就当没命中。
 * 注意这里不判断目录是否存在 —— 上层（setGamePath）已经单独检查过 mods 目录。
 */
export async function looksLikeGameDir(root: string): Promise<GameDirCheck> {
  const hits: string[] = [];
  for (const parts of GAME_MARKERS) {
    const rel = parts.join('/');
    const found = await stat(join(root, ...parts))
      .then((s) => s.isFile())
      .catch(() => false);
    if (found) hits.push(rel);
  }
  return { ok: hits.length > 0, hits };
}