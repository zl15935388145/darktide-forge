/**
 * 从拖拽进来的一堆路径里挑出可安装的东西。
 *
 * 拖拽是用户最顺手的入口，也是最容易「静默失败」的地方：
 * 拖个文件夹、拖个不认识的格式、一次拖十几个包，都得说清楚哪些能装、哪些为什么不能。
 * 判定做成纯函数放这里，主进程与测试共用同一套规则。
 *
 * 注意这里只做「字符串层面」的初判：文件夹到底是真目录、里面有没有模组，
 * 由主进程 stat / 扫目录确认（见 core/folderMod.ts）。放纯函数里是为了能单测。
 */

export interface DropRejection {
  path: string;
  reason: string;
}

export interface DropItem {
  path: string;
  /** archive = 压缩包；folder = 目录（无扩展名的路径先按目录算，落盘前会 stat 确认） */
  kind: 'archive' | 'folder';
}

export interface DropPick {
  /** 全部候选（压缩包 + 文件夹），保持拖进来的顺序 */
  items: DropItem[];
  /** 只要压缩包的那部分，老调用方兼容用 */
  archives: string[];
  rejected: DropRejection[];
}

/** 能直接装的：zip 走 fflate，7z/rar/tar 系列交给 7-Zip（见 core/sevenZip.ts） */
const SUPPORTED = /\.(zip|7z|rar|tar|tar\.gz|tgz|gz)$/i;

/**
 * 一眼就看得出不是模组、也不是模组目录的扩展名，先在字符串层面拒掉，
 * 免得后面 stat 完再报一句用户看不懂的话。其余路径一律按「文件夹」收下，
 * 由主进程 stat 确认 —— 目录名带点（`BetterUI.v2`）很常见，不能靠有没有点来猜。
 */
const NOT_A_MOD = /\.(txt|md|json|log|png|jpe?g|webp|gif|bmp|ini|cfg|xml|csv|pdf|exe|msi|dll|bat|cmd|url|lnk)$/i;

export function pickItemsFromDrop(paths: string[]): DropPick {
  const items: DropItem[] = [];
  const rejected: DropRejection[] = [];
  const seen = new Set<string>();

  for (const path of paths) {
    if (typeof path !== 'string' || path.trim() === '') continue;
    // 同一个文件被拖两次（或按钮选包 + 拖拽同路径）只算一次，避免重复覆盖安装
    const key = path.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    if (SUPPORTED.test(path)) {
      items.push({ path, kind: 'archive' });
      continue;
    }
    if (NOT_A_MOD.test(path)) {
      rejected.push({ path, reason: '这不是模组压缩包，也不是模组文件夹' });
      continue;
    }
    // 剩下的按文件夹处理：整合包里全是这种目录，先收下，主进程再确认
    items.push({ path, kind: 'folder' });
  }

  return { items, archives: items.filter((i) => i.kind === 'archive').map((i) => i.path), rejected };
}