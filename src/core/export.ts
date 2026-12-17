/**
 * 导出：模组整合包（zip）与模组表格（CSV）。
 *
 * 这里只放「纯函数」——清单怎么组、说明怎么写、文件名怎么起、CSV 怎么转义，
 * 出问题能直接写单测；真正读写磁盘、弹保存框、调 7za 都在主进程 index.ts 里。
 *
 * 两个功能对同一份模组数据的口径必须一致：清单、表格、界面三者不能出现
 * 「界面上是启用、导出来是禁用」这种对不上的情况，所以两边都用 ExportModRow。
 */

/** 导出一行模组数据。字段命名与 InstalledMod 对齐，另外补了 N 网关联与分类 */
export interface ExportModRow {
  /** mods 下的目录名，也是加载顺序文件里写的那一串 */
  folder: string;
  /** 展示名（可能是手填或 N 网补的） */
  name: string;
  version: string | null;
  author: string | null;
  /** 是否登记在 mod_load_order.txt 且未被 -- 注释 */
  enabled: boolean;
  /** 顺序文件里的位次，从 1 开始；未登记为 null */
  orderIndex: number | null;
  /** 目录占用字节数，表格里换算成 MB */
  bytes: number;
  /** .mod 里声明的硬依赖 */
  requires: string[];
  /** .mod 里声明的排序要求 */
  loadAfter: string[];
  /** N 网关联（手动关联 / 安装来源 / info.json 主页），没有就是 null */
  nexus: { modId: number; url: string } | null;
  /** 工具里的分类标签 */
  tags: string[];
}

/** 整合包根目录里的 manifest.json */
export interface PackManifest {
  /** 固定标识，将来别的工具想认这个包就认它 */
  tool: 'darktide-forge';
  toolVersion: string;
  /** 清单格式版本：字段增删时加一，读的时候好判断 */
  format: 1;
  exportedAt: string;
  /** 有没有把模组文件打进包里。false 时包里只有清单和加载顺序 */
  includeFiles: boolean;
  modCount: number;
  /** 导出时 mod_load_order.txt 里的顺序（只记真正启用的目录名，保持原顺序） */
  order: string[];
  mods: ExportModRow[];
}

export interface ManifestOptions {
  toolVersion: string;
  /** ISO 字符串，调用方传进来而不是在这里取时间，便于测试 */
  exportedAt: string;
  includeFiles: boolean;
}

/** 组清单。顺序按传入顺序（界面上的排序结果），不在这里重排 */
export function buildManifest(rows: ExportModRow[], opts: ManifestOptions): PackManifest {
  return {
    tool: 'darktide-forge',
    toolVersion: opts.toolVersion,
    format: 1,
    exportedAt: opts.exportedAt,
    includeFiles: opts.includeFiles,
    modCount: rows.length,
    // 启用中的按 orderIndex 升序；没登记的（null）排最后，保持原顺序
    order: rows
      .filter((r) => r.enabled && r.orderIndex !== null)
      .slice()
      .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0))
      .map((r) => r.folder),
    mods: rows,
  };
}

export function manifestJson(manifest: PackManifest): string {
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

/** 文件名的日期段：本地时间，20261217-1330 */
export function stampOf(now: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return (
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
    `-${pad(now.getHours())}${pad(now.getMinutes())}`
  );
}

export function packFileName(now: Date): string {
  return `darktide-forge-pack-${stampOf(now)}.zip`;
}

export function tableFileName(now: Date): string {
  return `darktide-forge-mods-${stampOf(now)}.csv`;
}

/**
 * 整合包里的说明文件。
 *
 * 为什么中英各写一遍：这个包是拿来给人的（发给朋友、传群里），
 * 对方不一定是中文用户；两段都很短，不至于让人懒得看。
 */
export function buildPackReadme(manifest: PackManifest): string {
  const lines: string[] = [];
  lines.push('Darktide Forge — 模组整合包 / Mod pack');
  lines.push('');
  lines.push(`导出时间 / Exported: ${manifest.exportedAt}`);
  lines.push(`工具版本 / Tool: Darktide Forge v${manifest.toolVersion}`);
  lines.push(`模组数量 / Mods: ${manifest.modCount}`);
  lines.push(
    manifest.includeFiles
      ? '包含模组文件 / Contains mod files: 是 (yes)'
      : '包含模组文件 / Contains mod files: 否，只有清单与加载顺序 (no, manifest and load order only)',
  );
  lines.push('');
  lines.push('包内结构 / Structure');
  lines.push('  manifest.json        清单：名称、版本、作者、N 网编号、启用状态、加载顺序');
  lines.push('  README.txt           本文件');
  lines.push('  mods/mod_load_order.txt   导出时的加载顺序（原样复制）');
  if (manifest.includeFiles) lines.push('  mods/<目录>/...       模组文件本体');
  lines.push('');
  lines.push('怎么用 / How to use');
  lines.push('  1. 解压到任意位置。');
  if (manifest.includeFiles) {
    lines.push('  2. 把 mods 下的文件夹复制进游戏的 mods 目录；或者用 Darktide Forge 的「安装」逐个导入。');
  } else {
    lines.push('  2. 包里没有模组文件：照着 manifest.json 里的 N 网编号，逐个在 N 网下载。');
  }
  lines.push('  3. 需要还原顺序时，把 mod_load_order.txt 覆盖到 mods 根目录——覆盖前先备份原来那份。');
  lines.push('  4. 没装 Darktide Mod Loader 的话，先把框架装好，否则游戏不读 mods 目录。');
  lines.push('');
  lines.push('注意 / Note');
  lines.push('  模组版权归各自作者所有。把别人的模组文件转发给别人之前，请先确认作者授权与 N 网的使用条款；');
  lines.push('  本工具只负责打包，不代替任何人取得授权。');
  lines.push('  Mods belong to their authors. Check each author’s permission and the Nexus terms before you redistribute');
  lines.push('  any mod files; this tool only packs them and does not grant you any rights.');
  lines.push('');
  return lines.join('\r\n');
}

/**
 * CSV 单元格。
 *
 * 两个坑：
 * 1. 逗号、引号、换行必须用双引号包起来，引号自身再翻倍；
 * 2. `=` `+` `-` `@` 开头会被 Excel 当公式执行（CSV 注入）。模组名完全由作者决定，
 *    这里统一在前面加个单引号，让 Excel 按文本处理，别让人打开表格就被执行命令。
 */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  let text = typeof value === 'number' ? String(value) : value;
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text) || /^\s|\s$/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * 整张表。带 UTF-8 BOM，Excel 双击打开中文才不乱码；行尾用 CRLF，Windows 上的老习惯。
 */
export function buildCsv(
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
): string {
  const lines: string[] = [headers.map((h) => csvCell(h)).join(',')];
  for (const row of rows) lines.push(row.map((cell) => csvCell(cell)).join(','));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}