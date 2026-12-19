/**
 * mod_load_order.txt 的解析与改写。
 *
 * 设计约束（写代码时最容易踩的三条）：
 * 1. 未改动的行必须原样写回。用户会在文件里写注释、留空行、手工调顺序，
 *    整体重排一次就等于把他的手写内容冲掉，后续再也没法对比差异。
 * 2. 禁用是给行加 `--` 前缀，不是删行。行还在，位置也还在，重新启用要能回到原位。
 * 3. 所有写盘走 writeFileAtomic，先留 .bak 再 rename，断电不会留下半个文件。
 */
import { copyFile, mkdir, open, readFile, rename, rm, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { OrderEntry, OrderIssue } from './types.ts';
import { isReservedFolder } from './reserved.ts';

const DISABLED_PREFIX = '--';
/**
 * 目录名合法字符：字母（含中文等非 ASCII 字母）、数字、下划线、点、横线、空格。
 * 用 \p{L} 而不是 \w，是因为改了中文名的模组很常见 —— 用 \w 会把 `--自定义模组`
 * 当成注释，用户再也没法在界面里把它重新启用。
 */
const FOLDER_LIKE = /^[\p{L}\p{N}_.\- ]+$/u;

// 框架目录的判断放在 reserved.ts（那边不引 fs，渲染层也能用），这里直接转出，
// 老的 `from './loadOrder.ts'` 引用不用改。
export { isReservedFolder, RESERVED_FOLDERS } from './reserved.ts';

/** 注释句几乎都是整句：超过三个词、或以句点收尾的，不可能是模组目录名 */
function looksLikeFolderName(text: string): boolean {
  if (!text || text.length > 64) return false;
  if (!FOLDER_LIKE.test(text)) return false;
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length > 3) return false;
  if (words.length > 1 && /[.:：。]$/.test(text)) return false;
  return true;
}

/**
 * 磁盘上真实存在的模组目录名（小写）。
 *
 * 这一层存在的理由：`-- 名字`（破折号后带空格）到底是「被禁用的模组」还是「人手写的注释」，
 * 光看文本分不出来 —— Servo-Modquisitor 恰好就是用带空格的形式写禁用行的，实测它的
 * mod_load_order.txt 里 7 个禁用模组全是 `-- Healthbars` 这种写法。只看空格会把这 7 个
 * 模组全部判成注释，界面里它们凭空消失，诊断还会误报「8 个模组没登记」。
 * 主进程每次读写前用 setKnownFolders 灌一次目录表，命中才是模组。
 */
let knownFolderSet: Set<string> | null = null;

export function setKnownFolders(folders: string[] | null): void {
  knownFolderSet = folders && folders.length > 0 ? new Set(folders.map((f) => f.toLowerCase())) : null;
}

export function parseLoadOrder(text: string, knownFolders?: string[]): OrderEntry[] {
  const lines = text.split(/\r?\n/);
  const entries: OrderEntry[] = [];
  const known = knownFolders ? new Set(knownFolders.map((f) => f.toLowerCase())) : knownFolderSet;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (trimmed === '') {
      entries.push({ line: i + 1, raw, kind: 'blank', name: '', enabled: false });
      continue;
    }

    if (trimmed.startsWith(DISABLED_PREFIX)) {
      const afterPrefix = trimmed.slice(DISABLED_PREFIX.length);
      const rest = afterPrefix.trim();
      const spaced = /^\s/.test(afterPrefix);
      // 判据按可靠程度排：
      // 1) 名字在 mods 目录里真实存在 → 一定是被禁用的模组（无论有没有空格、有几个词）；
      // 2) `--` 后紧跟空格且对不上任何目录 → 人手写的注释；
      // 3) 剩下的按形状看（整句、带标点、超过三个词的一律是注释）。
      const matched = known !== null && rest !== '' && known.has(rest.toLowerCase());
      const isComment = rest === '' || (!matched && (spaced || !looksLikeFolderName(rest)));
      if (isComment) {
        entries.push({ line: i + 1, raw, kind: 'comment', name: '', enabled: false });
      } else {
        entries.push({
          line: i + 1,
          raw,
          kind: 'mod',
          name: rest,
          enabled: false,
          // 记住原来的间距，写回时原样复现
          pad: spaced ? afterPrefix.slice(0, afterPrefix.length - afterPrefix.trimStart().length) : '',
        });
      }
      continue;
    }

    if (trimmed.startsWith('#') || trimmed.startsWith(';')) {
      entries.push({ line: i + 1, raw, kind: 'comment', name: '', enabled: false });
      continue;
    }

    entries.push({ line: i + 1, raw, kind: 'mod', name: trimmed, enabled: true });
  }

  return entries;
}

export function serializeLoadOrder(entries: OrderEntry[], eol = '\n'): string {
  return entries.map((e) => (e.kind === 'mod' ? formatModLine(e.name, e.enabled, e.pad) : e.raw)).join(eol);
}

/**
 * 保留用户文件的换行风格。
 * 原本是 CRLF 的文件被我们写成 LF，git diff 会显示整文件改动，
 * 用户也会以为「工具重写了我的顺序」。
 */
export function detectEol(text: string): string {
  return text.includes('\r\n') ? '\r\n' : '\n';
}

function formatModLine(name: string, enabled: boolean, pad = ''): string {
  return enabled ? name : DISABLED_PREFIX + pad + name;
}

export function listMods(entries: OrderEntry[]): { name: string; enabled: boolean; line: number }[] {
  return entries.filter((e) => e.kind === 'mod').map((e) => ({ name: e.name, enabled: e.enabled, line: e.line }));
}

/** 文本级操作统一返回新文本，调用方自己决定何时落盘 */
export interface TextEditResult {
  text: string;
  changed: boolean;
  /** 给界面用的说明，失败时能说清为什么没改 */
  reason?: string;
}

function findEntry(entries: OrderEntry[], name: string): number {
  const exact = entries.findIndex((e) => e.kind === 'mod' && e.name === name);
  if (exact >= 0) return exact;
  // Windows 目录不区分大小写，用户从资源管理器复制的名字大小写经常对不上
  const lower = name.toLowerCase();
  return entries.findIndex((e) => e.kind === 'mod' && e.name.toLowerCase() === lower);
}

export function setEnabled(text: string, name: string, enabled: boolean): TextEditResult {
  const entries = parseLoadOrder(text);
  const idx = findEntry(entries, name);
  if (idx < 0) return { text, changed: false, reason: `${name} 不在加载顺序中` };

  // 同名重复行一起改：只改第一行的话，后面那条仍保持旧状态，游戏仍会按旧状态加载
  const key = entries[idx].name.toLowerCase();
  let changed = false;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (entry.kind !== 'mod' || entry.name.toLowerCase() !== key || entry.enabled === enabled) continue;
    entries[i] = { ...entry, enabled };
    changed = true;
  }
  if (!changed) return { text, changed: false };
  return { text: serializeLoadOrder(entries, detectEol(text)), changed: true };
}

/** 批量启停的结果：除了文本，还要告诉界面哪些真的动了、哪些压根不在顺序文件里 */
export interface BulkToggleResult extends TextEditResult {
  changedNames: string[];
  missing: string[];
}

/**
 * 按给定顺序重排模组行，注释与空行原地不动。
 *
 * 为什么不是「把整份文件按新顺序重新拼」：DML 的模板注释在文件头部，用户也常在一组
 * 模组中间插注释分段。整体重拼会把它们挪到别处，等于把用户手工整理的结构冲掉。
 * 这里只把 kind === 'mod' 的那些位置重填，其它行一个字节都不动。
 */
export function reorderMods(text: string, order: string[]): TextEditResult {
  const entries = parseLoadOrder(text);
  const modPositions = entries.map((e, i) => (e.kind === 'mod' ? i : -1)).filter((i) => i >= 0);
  if (modPositions.length === 0) return { text, changed: false, reason: '顺序文件里没有模组' };

  const current = modPositions.map((i) => entries[i]);
  const used = new Set<number>();
  const next: OrderEntry[] = [];

  for (const name of order) {
    const lower = name.toLowerCase();
    const idx = current.findIndex((entry, i) => !used.has(i) && entry.name.toLowerCase() === lower);
    if (idx >= 0) {
      used.add(idx);
      next.push(current[idx]);
    }
  }
  // order 里没提到的一律按原顺序接在后面：宁可少动，也不能把模组弄丢
  current.forEach((entry, i) => {
    if (!used.has(i)) next.push(entry);
  });

  if (next.length !== current.length) return { text, changed: false, reason: '排序结果和当前模组数量对不上' };

  const same = next.every((entry, i) => entry === current[i]);
  if (same) return { text, changed: false };

  const out = [...entries];
  modPositions.forEach((pos, i) => {
    out[pos] = next[i];
  });
  return { text: serializeLoadOrder(out, detectEol(text)), changed: true };
}

/**
 * 把一组模组整体挪到 beforeName 之前（beforeName 为 null 表示挪到末尾）。
 * 拖拽排序用这个：一次拖动可能带着多个模组，它们之间的相对顺序必须保持不变。
 */
export function moveModsBefore(text: string, names: string[], beforeName: string | null): TextEditResult {
  const entries = parseLoadOrder(text);
  const mods = entries.map((e, i) => (e.kind === 'mod' ? { entry: e, pos: i } : null)).filter((x) => x !== null) as {
    entry: OrderEntry;
    pos: number;
  }[];
  if (mods.length === 0) return { text, changed: false, reason: '顺序文件里没有模组' };

  const wanted = new Set(names.map((n) => n.toLowerCase()));
  const moving = mods.filter((m) => wanted.has(m.entry.name.toLowerCase()));
  if (moving.length === 0) return { text, changed: false, reason: '要移动的模组不在顺序文件里' };

  // 拖到自己人身上等于没动：整组挪到组内某一行前面，结果和原来一样，
  // 直接返回无变化，免得 UI 白提示一次「已移动」
  if (beforeName && wanted.has(beforeName.toLowerCase())) {
    return { text, changed: false };
  }

  const remaining = mods.filter((m) => !wanted.has(m.entry.name.toLowerCase()));
  let insertAt = remaining.length;
  if (beforeName) {
    const at = remaining.findIndex((m) => m.entry.name.toLowerCase() === beforeName.toLowerCase());
    if (at < 0) return { text, changed: false, reason: `${beforeName} 不在顺序文件里` };
    insertAt = at;
  }

  const next = [...remaining.slice(0, insertAt), ...moving, ...remaining.slice(insertAt)];
  const same = next.every((m, i) => m === mods[i]);
  if (same) return { text, changed: false };

  const out = [...entries];
  next.forEach((m, i) => {
    out[mods[i].pos] = m.entry;
  });
  return { text: serializeLoadOrder(out, detectEol(text)), changed: true };
}

/**
 * 一次改多个模组的启停。
 *
 * 为什么不复用 setEnabled 挨个跑：每调一次都要读整份文件、再整份原子写 + 留一份 .bak。
 * 十来个模组就是十几次写盘和十几个备份，既慢又会把备份目录刷满。这里读一次、写一次。
 * 名字大小写不一致、同一个名字被选了两次，都已经在内部消化掉。
 */
export function setEnabledMany(text: string, names: string[], enabled: boolean): BulkToggleResult {
  const entries = parseLoadOrder(text);
  const changedNames: string[] = [];
  const missing: string[] = [];

  const wantedKeys = [...new Set(names.map((n) => n.trim().toLowerCase()).filter((n) => n !== ''))];
  for (const name of new Set(names)) {
    if (findEntry(entries, name) < 0) missing.push(name);
  }

  for (const key of wantedKeys) {
    const hits = entries.filter((e) => e.kind === 'mod' && e.name.toLowerCase() === key);
    if (hits.length === 0) continue;
    let changedName = false;
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (entry.kind !== 'mod' || entry.name.toLowerCase() !== key || entry.enabled === enabled) continue;
      entries[i] = { ...entry, enabled };
      changedName = true;
    }
    if (changedName) changedNames.push(hits[0].name);
  }

  if (changedNames.length === 0) {
    const reason = missing.length > 0 ? '选中的模组都不在加载顺序里' : '状态没有需要改的';
    return { text, changed: false, changedNames, missing, reason };
  }
  return { text: serializeLoadOrder(entries, detectEol(text)), changed: true, changedNames, missing };
}

export function appendMod(text: string, name: string, position?: number): TextEditResult {
  const entries = parseLoadOrder(text);
  if (findEntry(entries, name) >= 0) return { text, changed: false, reason: `${name} 已在加载顺序中` };

  const entry: OrderEntry = { line: 0, raw: '', kind: 'mod', name, enabled: true };
  const modIndexes = entries.map((e, i) => (e.kind === 'mod' ? i : -1)).filter((i) => i >= 0);

  if (position !== undefined && position >= 0 && position < modIndexes.length) {
    entries.splice(modIndexes[position], 0, entry);
  } else {
    // 末尾的空行是文件结尾换行造成的，插在它前面才不会多出一行空白
    let insertAt = entries.length;
    while (insertAt > 0 && entries[insertAt - 1].kind === 'blank') insertAt--;
    entries.splice(insertAt, 0, entry);
  }

  return { text: serializeLoadOrder(entries, detectEol(text)), changed: true };
}

export function removeMod(text: string, name: string): TextEditResult {
  const entries = parseLoadOrder(text);
  const idx = findEntry(entries, name);
  if (idx < 0) return { text, changed: false, reason: `${name} 不在加载顺序中` };
  entries.splice(idx, 1);
  return { text: serializeLoadOrder(entries, detectEol(text)), changed: true };
}

/** 在模组条目之间移动，跳过注释与空行 —— 它们不该参与排序 */
export function moveMod(text: string, name: string, target: number): TextEditResult {
  const entries = parseLoadOrder(text);
  const idx = findEntry(entries, name);
  if (idx < 0) return { text, changed: false, reason: `${name} 不在加载顺序中` };

  const moving = entries[idx];
  const without = entries.filter((_, i) => i !== idx);
  const modIndexes = without.map((e, i) => (e.kind === 'mod' ? i : -1)).filter((i) => i >= 0);

  let insertAt: number;
  if (target >= modIndexes.length) {
    insertAt = without.length;
    while (insertAt > 0 && without[insertAt - 1].kind === 'blank') insertAt--;
  } else {
    insertAt = modIndexes[Math.max(0, target)];
  }

  without.splice(insertAt, 0, moving);
  return { text: serializeLoadOrder(without, detectEol(text)), changed: true };
}

export function moveModBy(text: string, name: string, delta: number): TextEditResult {
  const mods = listMods(parseLoadOrder(text));
  const current = mods.findIndex((m) => m.name === name);
  if (current < 0) return { text, changed: false, reason: `${name} 不在加载顺序中` };
  const target = Math.min(Math.max(current + delta, 0), mods.length - 1);
  if (target === current) return { text, changed: false };
  return moveMod(text, name, target);
}

/** 安全模式：把所有模组行注释掉，保留文件结构与用户注释 */
export function disableAll(text: string): TextEditResult {
  const entries = parseLoadOrder(text);
  let changed = false;
  const next = entries.map((e) => {
    if (e.kind === 'mod' && e.enabled) {
      changed = true;
      return { ...e, enabled: false };
    }
    return e;
  });
  return { text: changed ? serializeLoadOrder(next, detectEol(text)) : text, changed };
}

/**
 * 去重：同名模组只保留第一次出现的那一行，后面的整行删掉。
 * 保留首次出现是因为 checkOrder 也以第一次出现的位置判定顺序 —— 两边口径必须一致。
 */
export function dedupeMods(text: string): TextEditResult {
  const entries = parseLoadOrder(text);
  const slot = new Map<string, number>();
  const keep: OrderEntry[] = [];
  let removed = 0;

  for (const entry of entries) {
    if (entry.kind !== 'mod') {
      keep.push(entry);
      continue;
    }
    const key = entry.name.toLowerCase();
    const at = slot.get(key);
    if (at === undefined) {
      slot.set(key, keep.length);
      keep.push(entry);
      continue;
    }
    removed++;
    // 同名的禁用来 + 启用来并存时留启用那条：出现两条本身就是「启用过一次」的痕迹，
    // 保留禁用行会让用户觉得点了启用又被自己改回去了
    if (!keep[at].enabled && entry.enabled) keep[at] = { ...keep[at], enabled: true, pad: '' };
  }

  if (removed === 0) return { text, changed: false, reason: '没有重复的模组行' };
  return { text: serializeLoadOrder(keep, detectEol(text)), changed: true };
}

/**
 * 把 name 挪到 afterName 正后方：依赖必须先加载，错序时点一下就对上了。
 * name 本来就排在后面时不动，避免「点一次反向挪一次」。
 */
export function moveModAfter(text: string, name: string, afterName: string): TextEditResult {
  const mods = listMods(parseLoadOrder(text));
  const from = mods.findIndex((m) => m.name.toLowerCase() === name.toLowerCase());
  const to = mods.findIndex((m) => m.name.toLowerCase() === afterName.toLowerCase());
  if (from < 0) return { text, changed: false, reason: `${name} 不在加载顺序里` };
  if (to < 0) return { text, changed: false, reason: `${afterName} 不在加载顺序里` };
  if (from > to) return { text, changed: false, reason: `${name} 已经排在 ${afterName} 后面` };
  // moveMod 的 target 是「模组条目里的位次」，把 name 移到 to 位就等于插到 afterName 之后
  return moveMod(text, name, to);
}

/**
 * 删掉顺序文件里指向不存在目录的行。
 *
 * 只删 kind === 'mod' 的行：注释和空行是用户手工整理的，动了就等于重写他的文件。
 * 大小写按 Windows 习惯忽略 —— 磁盘上是 `Reconnect`、文件里写 `reconnect` 也算存在。
 */
export function removeMissingRows(text: string, folders: string[]): TextEditResult & { removed: string[] } {
  const onDisk = new Set(folders.map((f) => f.toLowerCase()));
  const entries = parseLoadOrder(text);
  const removed: string[] = [];
  const next = entries.filter((entry) => {
    if (entry.kind !== 'mod') return true;
    if (onDisk.has(entry.name.toLowerCase())) return true;
    removed.push(entry.name);
    return false;
  });
  if (removed.length === 0) return { text, changed: false, reason: '没有失效的行', removed };
  return { text: serializeLoadOrder(next, detectEol(text)), changed: true, removed };
}

/** 把 dmf / base 这些「不该出现在顺序文件里」的行整行删掉（注释、空行原样保留） */
export function removeReservedRows(text: string): TextEditResult & { removed: string[] } {
  const entries = parseLoadOrder(text);
  const removed: string[] = [];
  const next = entries.filter((entry) => {
    if (entry.kind !== 'mod') return true;
    if (!isReservedFolder(entry.name)) return true;
    removed.push(entry.name);
    return false;
  });
  if (removed.length === 0) return { text, changed: false, reason: '顺序文件里没有 base / dmf', removed };
  return { text: serializeLoadOrder(next, detectEol(text)), changed: true, removed };
}

/**
 * 把磁盘上存在但没登记的目录追加到顺序文件末尾（默认启用）。
 * base / dmf 排除：它们由 DML 自己加载，写进顺序文件游戏会起不来（见 isReservedFolder）。
 */
export function appendUnlistedRows(text: string, folders: string[]): TextEditResult & { added: string[] } {
  const registered = new Set(listMods(parseLoadOrder(text)).map((m) => m.name.toLowerCase()));
  const added = folders.filter(
    // base / dmf 永远不追加：写进顺序文件会让游戏启动失败（见 isReservedFolder）。
    // 以前这里把 dmf 单独插到第一行，看似「照顾框架」，实际正好踩中 DML 的禁令。
    (f) => !isReservedFolder(f) && !registered.has(f.toLowerCase()),
  );
  if (added.length === 0) return { text, changed: false, reason: '没有未登记的可追加目录', added };

  let out = text;
  for (const name of added) {
    // 逐个走 appendMod：它已经处理了「末尾空行」和「已存在」两种情况
    out = appendMod(out, name).text;
  }
  return { text: out, changed: out !== text, added };
}

/**
 * 把一行模组插到「第一行模组」之前，头部注释块保持原位。
 *
 * 顺序文件的头部是 DML 自带的那一大段说明，直接插到第 1 行会把注释顶下去，
 * 用户表面上看到的是「文件被重写了」。所以找第一条 kind === 'mod' 的行作为锚点。
 */
export function insertModAtTop(text: string, name: string): TextEditResult {
  const entries = parseLoadOrder(text);
  const firstMod = entries.find((e) => e.kind === 'mod');
  if (!firstMod) return appendMod(text, name);
  if (listMods(entries).some((m) => m.name.toLowerCase() === name.toLowerCase())) {
    return { text, changed: false, reason: `${name} 已经在加载顺序里` };
  }
  const lines = text.split(/\r?\n/);
  lines.splice(firstMod.line - 1, 0, name);
  return { text: lines.join(detectEol(text)), changed: true };
}

/**
 * 把若干模组整体挪到「第一行模组」之前，保持 names 给的先后顺序。
 *
 * 用于社区规则里那 19 个「必须排最前」的模组：它们的相对顺序是规则表定的，
 * 不能按字典序乱放。已经在最前面的不会重复插；不在文件里的一律跳过（那是没装，不是要新建）。
 */
export function moveModsToTop(text: string, names: string[]): TextEditResult & { moved: string[] } {
  const entries = parseLoadOrder(text);
  const present = new Set(listMods(entries).map((m) => m.name.toLowerCase()));
  const wanted = names.filter((n) => present.has(n.toLowerCase()));
  if (wanted.length === 0) return { text, changed: false, reason: '要前置的模组都不在顺序文件里', moved: [] };

  const eol = detectEol(text);
  const wantedLower = wanted.map((n) => n.toLowerCase());
  const currentMods = listMods(entries);

  // 已经全部排在最前面时不做任何改动，避免「点一次就多一次备份」
  const firstIndexes = currentMods.slice(0, wanted.length).map((m) => m.name.toLowerCase());
  if (firstIndexes.length === wanted.length && firstIndexes.every((n, i) => n === wantedLower[i])) {
    return { text, changed: false, reason: '这些模组已经排在最前面了', moved: [] };
  }

  // 先删掉文件里原有的这些行（保留原行的启用状态），再按 names 顺序插回去
  const kept: string[] = [];
  const keptEntries: OrderEntry[] = [];
  const stateOf = new Map<string, boolean>();
  for (const entry of entries) {
    if (entry.kind === 'mod' && wantedLower.includes(entry.name.toLowerCase())) {
      stateOf.set(entry.name.toLowerCase(), entry.enabled);
      continue;
    }
    kept.push(entry.raw);
    keptEntries.push(entry);
  }
  const out = [...kept];
  const firstModLine = keptEntries.findIndex((e) => e.kind === 'mod');
  const anchor = firstModLine < 0 ? out.length : firstModLine;
  const head = wanted.map((n) => {
    const enabled = stateOf.get(n.toLowerCase()) ?? true;
    return enabled ? n : DISABLED_PREFIX + n;
  });
  out.splice(anchor, 0, ...head);
  return { text: out.join(eol), changed: true, moved: wanted };
}

/**
 * 从零生成一份顺序文件：按给定目录列表逐行写出。
 * 只在文件不存在时用 —— 用户已有文件就绝不该走这条路。
 */
export function buildOrderFromScratch(folders: string[], eol = '\r\n'): string {
  // 不含 base / dmf：DML 自己会加载它们，写进列表游戏就起不来（见 isReservedFolder）
  const names = folders.filter((f) => !isReservedFolder(f));
  // DML 相关的目录排在前面，其余按名称排，只是给用户一个顺眼的起点
  names.sort((a, b) => {
    const rank = (n: string): number => {
      const low = n.toLowerCase();
      if (low.startsWith('dml') || low.includes('mod_loader')) return 0;
      return 1;
    };
    const d = rank(a) - rank(b);
    return d !== 0 ? d : a.localeCompare(b, 'en');
  });
  return names.map((n) => formatModLine(n, true)).join(eol) + eol;
}

/** 已知依赖关系（依赖 → 被依赖）时检查顺序。缺少元数据的模组不会进这张表，也就不会被误判。 */
export function checkOrder(
  entries: OrderEntry[],
  folders: string[],
  dependencyOf: Record<string, string[]>,
): OrderIssue[] {
  const issues: OrderIssue[] = [];
  const mods = listMods(entries);

  const seen = new Map<string, number>();
  for (const m of mods) {
    const key = m.name.toLowerCase();
    if (seen.has(key)) {
      issues.push({ level: 'error', code: 'duplicate', name: m.name, line: m.line, firstLine: seen.get(key), message: `${m.name} 重复出现在第 ${seen.get(key)} 行和第 ${m.line} 行` });
    } else {
      seen.set(key, m.line);
    }
  }

  const onDisk = new Set(folders.map((f) => f.toLowerCase()));
  for (const m of mods) {
    // 先判这条：dmf / base 只要出现在文件里就是错的，不管磁盘上有没有这个目录。
    // 用 error 而不是 warn，是因为后果是「游戏启动失败」，不是「某个模组不生效」。
    if (isReservedFolder(m.name)) {
      issues.push({
        level: 'error',
        code: 'reserved-folder',
        name: m.name,
        line: m.line,
        message: `${m.name} 不能写进加载顺序：DML 自己会加载它，登记后游戏会启动失败`,
      });
      continue;
    }
    if (!onDisk.has(m.name.toLowerCase())) {
      issues.push({ level: 'error', code: 'missing-folder', name: m.name, line: m.line, message: `${m.name} 已登记，但 mods 目录里没有这个文件夹` });
    }
  }

  const position = new Map<string, number>();
  // 重复条目的位置以第一次出现为准，否则重复行会把位置覆盖成后面那行，
  // 让真正的顺序问题漏检。
  mods.forEach((m, i) => {
    const key = m.name.toLowerCase();
    if (!position.has(key)) position.set(key, i);
  });

  for (const [mod, deps] of Object.entries(dependencyOf)) {
    const self = position.get(mod.toLowerCase());
    if (self === undefined) continue;
    for (const dep of deps) {
      const depPos = position.get(dep.toLowerCase());
      if (depPos === undefined) {
        issues.push({ level: 'error', code: 'order-violation', name: mod, dep, message: `${mod} 依赖 ${dep}，但它没有启用或未安装` });
        continue;
      }
      if (depPos > self) {
        issues.push({ level: 'error', code: 'order-violation', name: mod, dep, line: mods[self].line, message: `${mod} 排在 ${dep} 之前，依赖必须先加载` });
      }
    }
  }

  return issues;
}

export function findUnlisted(entries: OrderEntry[], folders: string[]): OrderIssue[] {
  const registered = new Set(listMods(entries).map((m) => m.name.toLowerCase()));
  return folders
    // base / dmf 不报「未登记」：它们本来就不该出现在顺序文件里（见 isReservedFolder），
    // 提示它们没登记只会把用户引向「点一下把它加进去」，而那正好会让游戏起不来
    .filter((f) => !isReservedFolder(f) && !registered.has(f.toLowerCase()))
    .map((f) => ({ level: 'warn', code: 'unlisted-folder' as const, name: f, message: `${f} 存在于磁盘，但没有登记到加载顺序，不会生效` }));
}

/**
 * 原子写 + 备份。
 * 顺序文件写坏了游戏直接起不来，所以这里不接受「直接覆盖」这种写法。
 */
const writeLocks = new Map<string, Promise<unknown>>();

function writeLockKey(file: string): string {
  const abs = resolve(file);
  return process.platform === 'win32' ? abs.toLowerCase() : abs;
}

/** 同一路径的写入严格串行，防止并发 IPC 同时写 .bak 和 rename 造成丢更新 */
function withWriteLock<T>(file: string, task: () => Promise<T>): Promise<T> {
  const key = writeLockKey(file);
  const prev = writeLocks.get(key) ?? Promise.resolve();
  const next = prev.then(task, task);
  const tail = next.then(
    () => undefined,
    () => undefined,
  );
  writeLocks.set(key, tail);
  void tail.then(() => {
    if (writeLocks.get(key) === tail) writeLocks.delete(key);
  });
  return next;
}

export async function writeFileAtomic(file: string, content: string, options: { backup?: boolean } = {}): Promise<{ backupPath: string | null }> {
  return withWriteLock(file, async () => {
    const dir = dirname(file);
    await mkdir(dir, { recursive: true });

    let backupPath: string | null = null;
    const exists = await stat(file).then(() => true).catch(() => false);
    if (exists && options.backup !== false) {
      backupPath = `${file}.bak`;
      await copyFile(file, backupPath);
    }

    const tmp = join(dir, `.${Date.now()}-${Math.random().toString(16).slice(2)}.tmp`);
    try {
      const handle = await open(tmp, 'w');
      try {
        await handle.writeFile(content, 'utf8');
        await handle.sync();
      } finally {
        await handle.close();
      }
      await rename(tmp, file);
    } catch (err) {
      // 写盘或换名任何一步失败都不能留下 .tmp 垃圾文件
      await rm(tmp, { force: true }).catch(() => {});
      throw err;
    }

    return { backupPath };
  });
}

export async function readTextFile(file: string): Promise<string | null> {
  try {
    return await readFile(file, 'utf8');
  } catch {
    return null;
  }
}