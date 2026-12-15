/**
 * 日志正文的英文化。
 *
 * 日志是主进程写的，格式是「一句中文消息 + 可选的 JSON 附加信息」，
 * 例如：`扫描 mods {"mods":40,"ms":111}`。这些行同时会落盘，
 * 所以不能在写入时按当前语言改写 —— 同一个日志文件里中英混着更难排查。
 * 折中做法：**只在显示时翻消息部分**，JSON 原样留着。
 *
 * 没收录的消息保持中文。日志本来就是给排查看的，宁可留原文，
 * 也不要出现一句被截断的英文。
 */

import { makeMatcher } from './textMatch.ts';

const LOG_EN: Record<string, string> = {
  'Nexus 账号已退出': 'Nexus account signed out',
  'Steam 启动失败，改成直接启动 exe': 'Steam launch failed — starting the exe directly',
  主进程未捕获异常: 'Uncaught exception in the main process',
  保存手填信息: 'Save hand-filled info',
  '关联 N 网': 'Link Nexus page',
  '分类：删除 {0}': 'Category: delete {0}',
  '分类：改名 {0} → {1}': 'Category: rename {0} → {1}',
  '分类：新建 {0}': 'Category: create {0}',
  切换模组总开关: 'Toggle mods master switch',
  切换模组总开关被拦下: 'Mods master switch blocked',
  切换翻译引擎: 'Switch translation engine',
  创建下载任务: 'Create download task',
  创建下载任务失败: 'Failed to create download task',
  加载模组封面: 'Load mod cover',
  升级模组: 'Upgrade mod',
  升级模组失败: 'Failed to upgrade mod',
  '卸载 {0}': 'Uninstall {0}',
  '卸载失败 {0}': 'Uninstall failed: {0}',
  '启动游戏（Steam）': 'Launch game (Steam)',
  '启动游戏（直启 exe）': 'Launch game (direct exe)',
  回收站删除失败: 'Failed to delete from trash',
  安装体检完成: 'Install pre-check finished',
  '安装体检被拒：没有可安装的包': 'Install pre-check refused: no installable archive',
  '安装体检被拒：没有游戏目录': 'Install pre-check refused: no game folder',
  '安装失败 {0}': 'Install failed: {0}',
  '安装成功 {0}': 'Installed {0}',
  '安装被拒：没有可安装的包': 'Install refused: no installable archive',
  '安装被拒：没有游戏目录': 'Install refused: no game folder',
  导入模组数据库: 'Import mod database',
  '已自动关联 {0} → #{1} {2}': 'Auto-linked {0} → #{1} {2}',
  应用启动: 'App started',
  开始安装: 'Install started',
  当天日志已清空: "Today's log cleared",
  托盘创建失败: 'Failed to create the tray icon',
  托盘就绪: 'Tray ready',
  '扫描 mods': 'Scanning mods',
  '批量卸载 {0}/{1}': 'Batch uninstall {0}/{1}',
  拦截了非本地导航: 'Blocked a non-local navigation',
  '新建 mods 目录': 'Create mods folder',
  '新建 mods 目录失败': 'Failed to create the mods folder',
  '未处理的 Promise 拒绝': 'Unhandled promise rejection',
  检查模组更新: 'Check mod updates',
  清空回收站: 'Empty trash',
  清空译文缓存: 'Clear translation cache',
  清除手填信息: 'Clear hand-filled info',
  离线翻译失败: 'Offline translation failed',
  '离线翻译：开始下载模型': 'Offline translation: downloading model',
  '离线翻译：模型加载失败，换下一个源': 'Offline translation: model load failed, trying the next source',
  '离线翻译：模型加载彻底失败': 'Offline translation: model load failed for good',
  '离线翻译：模型就绪': 'Offline translation: model ready',
  移除模组数据库: 'Remove mod database',
  窗口与启动设置: 'Window and startup settings',
  翻译失败: 'Translation failed',
  自动关联出错: 'Auto-link error',
  '自动关联失败 {0}': 'Auto-link failed: {0}',
  '自动关联跳过 {0}': 'Auto-link skipped: {0}',
  自动安装失败: 'Auto-install failed',
  自动安装完成: 'Auto-install finished',
  自动排序没有执行: 'Auto-sort did nothing',
  '补齐 N 网详情': 'Fill in Nexus details',
  '解除 N 网关联': 'Unlink Nexus page',
  设置开机自启失败: 'Failed to set launch-at-startup',
  设置游戏目录: 'Set game folder',
  '设置游戏目录失败：没有 mods 目录': 'Failed to set game folder: no mods folder',
  诊断失败: 'Diagnose failed',
  诊断完成: 'Diagnose finished',
  诊断报告已复制: 'Diagnose report copied',
  选包对话框返回: 'Archive picker returned',
  '顺序文件：{0}': 'Load order: {0}',
  '顺序文件：{0} 没有改动': 'Load order: {0} unchanged',
  '顺序文件：按磁盘生成': 'Load order: built from disk',
};

const match = makeMatcher(LOG_EN);

/** 日志行里附加信息的起点：空白 + JSON 的 { 或 [ */
const META_START = /\s+[\[{]/;

/**
 * 翻译一行日志的正文。
 * 只替换消息部分，后面的 JSON 附加信息原样保留；没收录就整行返回原文。
 */
export function tLog(text: string, lang: string = 'en'): string {
  if (lang.toLowerCase().startsWith('zh')) return text;
  if (!text || !/[\u4e00-\u9fa5]/.test(text)) return text;
  const cut = text.search(META_START);
  const head = cut === -1 ? text : text.slice(0, cut);
  const tail = cut === -1 ? '' : text.slice(cut);
  const en = match(head);
  return en === null ? text : `${en}${tail}`;
}

/** 供测试用：词条条数 */
export const LOG_RULE_COUNT = Object.keys(LOG_EN).length;
