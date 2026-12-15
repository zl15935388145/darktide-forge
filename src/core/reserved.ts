/**
 * 框架目录：`base` 与 `dmf` 只能待在 mods 目录里，不能写进 mod_load_order.txt。
 *
 * 依据是 DML 自己在顺序文件头部写下的第 4 条注释：
 *   「不要在列表中包含 "BASE" 或 "DMF" 文件夹，否则游戏会出错!」
 * 这两个目录由 DML 的加载器按约定自己拉起，列表里再写一次等于重复加载，
 * 表现是游戏直接启动失败。
 *
 * 单独放一个没有 Node 依赖的文件：loadOrder（要 fs）和 modRules（纯逻辑，
 * 会被渲染层间接引用）都要用这套判断，谁也别把 fs 拖给对方。
 */
export const RESERVED_FOLDERS: ReadonlySet<string> = new Set(['base', 'dmf']);

/** 是否是「只该待在磁盘上、不该进顺序文件」的框架目录 */
export function isReservedFolder(name: string): boolean {
  return RESERVED_FOLDERS.has(name.trim().toLowerCase());
}