/**
 * 7z / rar 的解包支持。
 *
 * 为什么不在 JS 里解：ZIP 是 DEFLATE，fflate 就够；7z 要用 LZMA/LZMA2/PPMd，
 * rar 是专有格式，纯 JS 没有靠得住的实现。硬塞一个 wasm 解码器（1–2 MB，还得跟打包）
 * 不如直接用 7-Zip 官方命令行 —— 它本来就是这些格式的参考实现。
 *
 * 工具来源按优先级找：
 *   1. 随包分发的 `vendor/7z/7za.exe`（7-Zip 官方 standalone 版，LGPL）—— 只支持
 *      7z / zip / tar / gz / bz2 / xz / cab。standalone 版**不含 rar 解码器**。
 *   2. 本机装的完整 7-Zip（`C:\Program Files\7-Zip\7z.exe`）—— 这个才带 rar。
 *   3. WinRAR 的 `UnRAR.exe` —— 只能解 rar。
 * 三种都没有时如实报错（rar 会明确说「装个 7-Zip」），而不是含糊地「解压失败」。
 *
 * 解包落在系统临时目录，读完立即删；条目形状与 fflate 的 unzipSync 一致
 * （相对路径 → 字节），所以上层体检与落盘只有一份实现。
 */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { ARCHIVE_LIMITS, checkEntryLimits } from './archiveLimits.ts';
import { checkRelativePath } from './pathGuard.ts';

export type ArchiveKind = 'zip' | '7z' | 'rar' | 'tar';

export interface SevenZipTool {
  exe: string;
  /** unrar 的命令行形状与 7z 不同（没有 -o 前缀那套写法） */
  kind: '7z' | 'unrar';
  /** 从哪来的，报错时能说清「谁解不开」 */
  origin: 'vendor' | 'system' | 'winrar';
}

/** 随包分发的内置 7za.exe 所在目录，主进程启动时注入（打包前后路径不同） */
let vendoredDir: string | null = null;

export function configureSevenZip(dir: string | null): void {
  vendoredDir = dir;
}

const SYSTEM_7Z = [
  'C:\\Program Files\\7-Zip\\7z.exe',
  'C:\\Program Files (x86)\\7-Zip\\7z.exe',
];

const SYSTEM_UNRAR = [
  'C:\\Program Files\\WinRAR\\UnRAR.exe',
  'C:\\Program Files (x86)\\WinRAR\\UnRAR.exe',
];

/**
 * 按格式挑工具。rar 不能交给内置 7za（standalone 版没编 rar 解码器），
 * 直接跳过它往下找完整的 7-Zip 或 UnRAR。
 * tar / tar.gz / gz 都是 7za 的标配能力，不用另找工具。
 */
export function findSevenZip(kind: ArchiveKind): SevenZipTool | null {
  if (kind !== 'rar' && vendoredDir) {
    const exe = join(vendoredDir, '7za.exe');
    if (existsSync(exe)) return { exe, kind: '7z', origin: 'vendor' };
  }

  for (const exe of SYSTEM_7Z) {
    if (existsSync(exe)) return { exe, kind: '7z', origin: 'system' };
  }

  for (const exe of SYSTEM_UNRAR) {
    if (existsSync(exe)) return { exe, kind: 'unrar', origin: 'winrar' };
  }

  return null;
}

/** 解包。失败时把 7z 自己那行错误带回来，比「解压失败」有用得多 */
export async function extractWith7z(
  tool: SevenZipTool,
  archivePath: string,
  outDir: string,
): Promise<{ ok: true; outDir: string } | { ok: false; error: string }> {
  await mkdir(outDir, { recursive: true });

  const args = tool.kind === '7z'
    ? ['x', '-y', '-bd', '-bso0', `-o${outDir}`, archivePath]
    : ['x', '-y', archivePath, `${outDir}${sep}`];

  return new Promise((resolve) => {
    execFile(tool.exe, args, { windowsHide: true, timeout: ARCHIVE_LIMITS.maxExtractMs, maxBuffer: 4 * 1024 * 1024 }, (err, _stdout, stderr) => {
      if (err) {
        const text = String(stderr || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean).pop();
        resolve({ ok: false, error: text || err.message });
        return;
      }
      resolve({ ok: true, outDir });
    });
  });
}

export interface ListedEntry {
  path: string;
  bytes: number;
  isDir: boolean;
  /** symlink 目标；非空说明是链接，落盘时会被当成普通文件内容，这里只用于提示 */
  link: string | null;
}

/**
 * 解压前先问 7-Zip「里面有什么」。
 *
 * 为什么必须预检：`x` 一开始就把内容往磁盘上倒，等解完再看大小已经晚了 ——
 * 磁盘可能已经被 4 GB 的 zip bomb 填满。`l -slt` 只读归档目录，几十毫秒。
 *
 * UnRAR 的输出格式完全不同，没有等价物，所以 rar 走「解压后复查」这条路。
 */
export async function listWith7z(
  tool: SevenZipTool,
  archivePath: string,
): Promise<{ ok: true; entries: ListedEntry[] } | { ok: false; error: string }> {
  if (tool.kind !== '7z') return { ok: true, entries: [] };

  const args = ['l', '-slt', '-ba', archivePath];
  return new Promise((resolve) => {
    execFile(
      tool.exe,
      args,
      { windowsHide: true, timeout: 30_000, maxBuffer: 16 * 1024 * 1024 },
      (err, stdout) => {
        if (err) {
          resolve({ ok: false, error: err.message });
          return;
        }
        resolve({ ok: true, entries: parseListOutput(String(stdout)) });
      },
    );
  });
}

/** 解析 `7z l -slt` 的键值块。格式不稳，字段缺失就按默认值处理，绝不抛异常 */
export function parseListOutput(text: string): ListedEntry[] {
  const entries: ListedEntry[] = [];
  let cur: { path?: string; size?: number; dir?: boolean; link?: string | null } = {};

  const flush = (): void => {
    if (cur.path) {
      entries.push({
        path: cur.path.replace(/\\/g, '/'),
        bytes: cur.dir ? 0 : (cur.size ?? 0),
        isDir: Boolean(cur.dir),
        link: cur.link ?? null,
      });
    }
    cur = {};
  };

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    if (!line.trim()) {
      flush();
      continue;
    }
    const eq = line.indexOf(' = ');
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 3);
    if (key === 'Path') cur.path = value;
    else if (key === 'Size') {
      const n = Number(value);
      if (Number.isFinite(n)) cur.size = n;
    } else if (key === 'Folder') cur.dir = value.trim() === '+';
    else if (key === 'Symbolic Link') cur.link = value.trim() || null;
  }
  flush();
  return entries;
}

/**
 * 预检：路径合法性 + 资源限额。任何一条不合规就整包拒绝，
 * 不给「先解一部分再说」的机会。
 */
function precheckEntries(entries: ListedEntry[]): string | null {
  const files = entries.filter((e) => !e.isDir);
  for (const entry of files) {
    const check = checkRelativePath(entry.path);
    if (!check.ok) return `压缩包里有不可信的条目：${entry.path.slice(0, 80)}（${check.reason ?? '路径不合法'}）`;
  }
  const limits = checkEntryLimits(files);
  return limits.ok ? null : limits.reason;
}

/** 递归读目录，键名用 `/` 分隔（与 zip 的条目名保持一致） */
async function readTree(root: string, dir = root, acc: Record<string, Uint8Array> = {}): Promise<Record<string, Uint8Array>> {
  const list = await readdir(dir, { withFileTypes: true });
  for (const ent of list) {
    const full = join(dir, ent.name);
    if (ent.isDirectory()) {
      await readTree(root, full, acc);
      continue;
    }
    if (!ent.isFile()) continue;
    const key = relative(root, full).split(sep).join('/');
    acc[key] = new Uint8Array(await readFile(full));
  }
  return acc;
}

/**
 * 把 7z/rar 解成「条目表」。
 *
 * 临时目录用系统 temp 而不是 mods 下 —— 这一步只是读，失败也不该在游戏目录留垃圾。
 * 读完立刻删掉，避免几十 MB 的东西一直堆着。
 *
 * 一个坑：7-Zip 命令行对 `.tar.gz` 只剥 gzip 那一层，解出来是一个 `.tar`，
 * 不会像图形界面那样一路解到底。所以解开后若只得到一个 .tar，就再解一层。
 */
export async function readEntriesVia7z(
  archivePath: string,
  kind: ArchiveKind,
): Promise<{ ok: true; entries: Record<string, Uint8Array> } | { ok: false; error: string }> {
  const tool = findSevenZip(kind);
  if (!tool) {
    const hint = kind === 'rar'
      ? 'rar 需要完整版 7-Zip 或 WinRAR 才解得开（内置的 7za 不含 rar 解码器）。装一个 7-Zip 就行，装完不用设置，重新拖一次即可'
      : '没找到可用的 7-Zip。重新安装本工具（内置 7za.exe 会一起装上），或自己装一个 7-Zip';
    return { ok: false, error: hint };
  }

  const stages: string[] = [];
  try {
    let current = archivePath;
    let entries: Record<string, Uint8Array> = {};

    for (let depth = 0; depth < 3; depth++) {
      const stage = await mkdtemp(join(tmpdir(), 'forge-7z-'));
      stages.push(stage);

      // 预检只对 7z 有效（UnRAR 没有等价输出），解完还有一次真实大小复查
      const listed = await listWith7z(tool, current);
      if (listed.ok && listed.entries.length > 0) {
        const problem = precheckEntries(listed.entries);
        if (problem) return { ok: false, error: problem };
      }

      const out = await extractWith7z(tool, current, stage);
      if (!out.ok) {
        const who = tool.origin === 'vendor' ? '内置 7za' : tool.origin === 'winrar' ? 'UnRAR' : '7-Zip';
        return { ok: false, error: `解压失败（${who}）：${out.error}` };
      }

      entries = await readTree(stage);
      const names = Object.keys(entries);

      // 解压后按真实字节数复查：声明大小可以是假的，磁盘上的字节不会
      const realCheck = checkEntryLimits(Object.entries(entries).map(([path, data]) => ({ path, bytes: data.length })));
      if (!realCheck.ok) return { ok: false, error: realCheck.reason ?? '解压后超出资源限额' };

      // 外层只是「tar.gz 的 gz」这种情况：唯一产出是 .tar，继续解
      if (names.length === 1 && /\.tar$/i.test(names[0])) {
        const inner = join(stage, names[0]);
        current = inner;
        continue;
      }
      break;
    }

    if (Object.keys(entries).length === 0) return { ok: false, error: '压缩包解出来是空的' };
    return { ok: true, entries };
  } finally {
    for (const stage of stages) await rm(stage, { recursive: true, force: true }).catch(() => {});
  }
}