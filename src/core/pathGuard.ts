/**
 * Windows 路径与文件名的统一防线。
 *
 * 为什么单独一个模块：模组名、压缩包条目名、下载保存名来自三处不可信输入
 * （渲染层、归档内容、HTTP 响应头），以前各写各的校验，规则不一致就会出现
 * 「这里拦了、那里漏了」。所有判断只写这一份，其余模块调用它。
 *
 * 覆盖的坑：
 * - `..` 与绝对路径 / 盘符 / UNC：逃出 mods 目录
 * - Windows 保留设备名（CON、NUL、COM1…）：落盘直接失败，或在 Win32 上被重定向到设备
 * - 尾随空格与尾随点：Windows 会静默去掉，`Foo.` 和 `Foo` 变成同一个目录，覆盖别人的模组
 * - 非法字符 `<>:"|?*` 与控制字符：NTFS 拒写
 * - 大小写不敏感：`Mod` 与 `mod` 在 Windows 上是同一个目录
 * - 路径长度：过深的目录在某些工具链下会失败
 *
 * 这里只做纯字符串判断，不碰磁盘 —— 便于单测，也不把 IO 错误混进校验逻辑。
 */

/** 单个目录 / 文件名的最大字符数（保守值，留出前缀与后缀空间） */
export const MAX_SEGMENT_LEN = 120;
/** 相对路径总长度上限。mods 目录本身的绝对路径通常 60–90 字符，这里按相对长度卡 */
export const MAX_RELATIVE_LEN = 220;
/** 目录深度上限（层数） */
export const MAX_DEPTH = 24;

/** Win32 设备名，带不带扩展名都算保留（`CON.txt` 同样不能用） */
const RESERVED_DEVICES = new Set([
  'con', 'prn', 'aux', 'nul',
  'com1', 'com2', 'com3', 'com4', 'com5', 'com6', 'com7', 'com8', 'com9',
  'lpt1', 'lpt2', 'lpt3', 'lpt4', 'lpt5', 'lpt6', 'lpt7', 'lpt8', 'lpt9',
]);

/** 统一成正斜杠，去掉开头的 `./`，便于后续按段判断 */
export function normalizeSlashes(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\.\//, '');
}

/** 判断单个路径段是不是 Windows 保留设备名（忽略扩展名与尾随点） */
export function isReservedDeviceName(segment: string): boolean {
  const stem = segment.replace(/\.+$/, '').split('.')[0] ?? '';
  return RESERVED_DEVICES.has(stem.toLowerCase());
}

/** 是否含 NTFS 不接受的字符或控制字符 */
export function hasIllegalChars(segment: string): boolean {
  // eslint 会嫌这个正则控制字符范围难读，但这就是 NTFS 的实际规则
  return /[<>:"|?*\u0000-\u001f]/.test(segment);
}

/** 是否以空格或点结尾（Windows 会静默吃掉，导致同名覆盖） */
export function hasBadTrailing(segment: string): boolean {
  return /[ .]$/.test(segment);
}

export interface PathCheck {
  ok: boolean;
  /** 出问题的原因，直接可以拼进用户提示 */
  reason?: string;
}

/**
 * 校验一条「相对路径」（归档条目或落盘相对路径）。
 *
 * 注意不是校验绝对路径：绝对路径、盘符、UNC 前缀一律拒绝，
 * 因为调用方只应该传相对 mods/ 的路径。
 */
export function checkRelativePath(rel: string): PathCheck {
  if (typeof rel !== 'string' || rel.trim() === '') return { ok: false, reason: '路径为空' };
  const normalized = normalizeSlashes(rel);
  if (normalized.includes('\0')) return { ok: false, reason: '路径含空字符' };
  if (normalized.startsWith('/')) return { ok: false, reason: `拒绝绝对路径：${rel}` };
  if (normalized.startsWith('//')) return { ok: false, reason: `拒绝 UNC 路径：${rel}` };
  if (/^[a-zA-Z]:/.test(normalized)) return { ok: false, reason: `拒绝带盘符的路径：${rel}` };
  if (normalized.length > MAX_RELATIVE_LEN) return { ok: false, reason: `路径过长（${normalized.length} > ${MAX_RELATIVE_LEN}）：${rel}` };

  const segments = normalized.split('/');
  if (segments.length > MAX_DEPTH) return { ok: false, reason: `目录层数过深（${segments.length} > ${MAX_DEPTH}）：${rel}` };

  for (const seg of segments) {
    if (seg === '' ) return { ok: false, reason: `路径里有空段：${rel}` };
    if (seg === '.' || seg === '..') return { ok: false, reason: `拒绝上级目录引用：${rel}` };
    if (seg.length > MAX_SEGMENT_LEN) return { ok: false, reason: `单段名称过长（${seg.length} > ${MAX_SEGMENT_LEN}）：${seg}` };
    if (hasIllegalChars(seg)) return { ok: false, reason: `名称含非法字符：${seg}` };
    if (hasBadTrailing(seg)) return { ok: false, reason: `名称以空格或点结尾：${seg}` };
    if (isReservedDeviceName(seg)) return { ok: false, reason: `Windows 保留设备名：${seg}` };
  }

  return { ok: true };
}

/**
 * 文件名净化：把不可信名字压成一个能落盘的单段名称。
 *
 * 与 checkRelativePath 的分工：这里「修正」，那边「拒绝」。
 * 用户自己选的保存名要尽量可用，所以非法字符替换成 `_`；
 * 而归档条目属于不可信内容，宁可整包拒绝也不猜作者意图。
 */
export function sanitizeSegment(input: string, fallback: string): string {
  const base = (input ?? '').split(/[\\/]/).pop() ?? '';
  let name = base
    .replace(/[\u0000-\u001f<>:"|?*]/g, '_')
    .replace(/[ .]+$/, '')
    .trim();
  if (!name) return fallback;
  // 保留名加前缀而不是直接拒绝：这个函数的结果一定会被拿去写盘
  if (isReservedDeviceName(name)) name = `_${name}`;
  if (name.length > MAX_SEGMENT_LEN) {
    const dot = name.lastIndexOf('.');
    const ext = dot > 0 && name.length - dot <= 10 ? name.slice(dot) : '';
    name = name.slice(0, MAX_SEGMENT_LEN - ext.length) + ext;
  }
  return name || fallback;
}

/** 目录名是否可安全用在 mods/ 下（单段，不含分隔符） */
export function isSafeModFolderName(name: string): PathCheck {
  if (typeof name !== 'string') return { ok: false, reason: '目录名不是字符串' };
  const trimmed = name.trim();
  if (!trimmed) return { ok: false, reason: '目录名为空' };
  // 首尾空格必须原样拒绝：trim 只用来判断「是不是全空白」，
  // 真正落盘的是原名，`Foo ` 在 Windows 上会变成 `Foo` 从而覆盖别人的目录
  if (name !== trimmed) return { ok: false, reason: '目录名首尾不能有空格' };
  if (trimmed === '.' || trimmed === '..') return { ok: false, reason: '目录名不能是 . 或 ..' };
  if (/[\\/]/.test(trimmed)) return { ok: false, reason: '目录名不能含路径分隔符' };
  return checkRelativePath(trimmed);
}

/**
 * target 是否落在 base 目录内（含自身不算）。
 *
 * 用字符串前缀判断而不是 realpath：调用方常在文件还不存在时就要判断，
 * 而且 realpath 会跟随符号链接，反而给了绕过机会。真正的写入路径还会被
 * 文件系统再校验一次，这里只是第一道。
 */
export function isInsideDir(baseDir: string, target: string): boolean {
  const norm = (p: string) => normalizeSlashes(p).replace(/\/+$/, '').toLowerCase();
  const base = norm(baseDir);
  const t = norm(target);
  return t.startsWith(`${base}/`);
}

/**
 * 把相对路径拼到 base 下，并确认没有逃出去。
 * 返回 null 表示这条相对路径不合法，调用方应拒绝，而不是修修补补。
 */
export function resolveInside(baseDir: string, rel: string): string | null {
  const check = checkRelativePath(rel);
  if (!check.ok) return null;
  const joined = `${normalizeSlashes(baseDir).replace(/\/+$/, '')}/${normalizeSlashes(rel)}`;
  return isInsideDir(baseDir, joined) ? joined : null;
}