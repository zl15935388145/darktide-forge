/**
 * 依赖解析与体检。
 *
 * 前提要说清楚：DML 本身没有依赖机制 —— 它只是把 mod_load_order.txt 从上到下依次加载，
 * 「依赖必须先加载」完全靠用户手工把被依赖的 mod 排在前面。
 * `require` / `load_after` / `load_before` 这三个字段来自 AML（Auto Mod Loading and Ordering），
 * 是社区给 DML 打的补丁，近两年的 mod 作者会顺手写在 .mod 里。
 *
 * 所以我们只把它们当「作者声明的意图」：提示缺失、提示被禁用、提示排错顺序，
 * 绝不替 DML 执行依赖解析，也不改加载顺序 —— 顺序始终由用户在顺序页决定。
 *
 * .mod 是 Lua 文件，可能语法错、可能引用别的文件。这里只做括号配对取字符串，
 * 不 eval、不猜、读不懂就当没写。
 */
import type { DepProblem, InstalledMod, ModDependency } from './types.ts';

export const EMPTY_DEPENDENCY: ModDependency = { requires: [], loadAfter: [], loadBefore: [] };

/** 单个字段最多认这么多条，防止有人把整张表塞进来撑爆界面 */
const MAX_DEPS = 20;
const MAX_NAME_LEN = 64;

/** 目录名可以带中文和空格，只挡路径分隔符与真正的非法字符（与 isSafeFolderName 同口径） */
function cleanName(raw: string): string | null {
  const text = raw.trim();
  if (!text || text.length > MAX_NAME_LEN) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\\/:*?"<>|\u0000-\u001f]/.test(text)) return null;
  return text;
}

/**
 * 去掉 Lua 注释，字符串原样保留。
 *
 * 必须先去注释：作者经常把一条依赖 `-- "not_installed_mod",` 注释掉，
 * 不去注释就会报一条根本不存在的缺失依赖，用户按提示装了个没用的东西。
 */
export function stripLuaComments(source: string): string {
  let out = '';
  let i = 0;
  const n = source.length;

  while (i < n) {
    const c = source[i];

    // 块注释 --[[ ... ]] / --[==[ ... ]==]，先于行注释判断
    if (c === '-' && source[i + 1] === '-') {
      const block = /^--\[(=*)\[/.exec(source.slice(i, i + 64));
      if (block) {
        const close = `]${block[1]}]`;
        const end = source.indexOf(close, i + block[0].length);
        i = end < 0 ? n : end + close.length;
        continue;
      }
      const nl = source.indexOf('\n', i);
      i = nl < 0 ? n : nl;
      continue;
    }

    // 长括号字符串 [[ ... ]] / [==[ ... ]==]，内部可能含有 -- 与花括号
    if (c === '[') {
      const long = /^\[(=*)\[/.exec(source.slice(i, i + 64));
      if (long) {
        const close = `]${long[1]}]`;
        const end = source.indexOf(close, i + long[0].length);
        const stop = end < 0 ? n : end + close.length;
        out += source.slice(i, stop);
        i = stop;
        continue;
      }
    }

    // 普通字符串整段拷贝，里面的 -- 不是注释
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n) {
        if (source[j] === '\\') {
          j += 2;
          continue;
        }
        if (source[j] === c) {
          j++;
          break;
        }
        j++;
      }
      out += source.slice(i, j);
      i = j;
      continue;
    }

    out += c;
    i++;
  }

  return out;
}

/**
 * 从 `{` 开始做括号配对，取出一层之内的字符串字面量。
 * 嵌套表里的字符串也算（作者偶尔会写成 { { "a" }, "b" }），但更深的层级不展开。
 */
function readStringList(source: string, openIndex: number): string[] {
  const items: string[] = [];
  let depth = 0;
  let i = openIndex;
  const n = source.length;

  while (i < n) {
    const c = source[i];

    if (c === '{') {
      depth++;
      i++;
      continue;
    }
    if (c === '}') {
      depth--;
      i++;
      if (depth <= 0) break;
      continue;
    }

    if (c === '"' || c === "'") {
      let j = i + 1;
      let text = '';
      while (j < n) {
        if (source[j] === '\\') {
          text += source[j + 1] ?? '';
          j += 2;
          continue;
        }
        if (source[j] === c) {
          j++;
          break;
        }
        text += source[j];
        j++;
      }
      const name = cleanName(text);
      if (name) items.push(name);
      i = j;
      continue;
    }

    i++;
  }

  return items;
}

/** 取某个字段的表值；字段不存在或不是表就返回空数组 */
function pickList(source: string, key: string): string[] {
  // \b 能挡住 xxx_require 这类前缀；但挡不住 mod.require = {...}，那种写法本来就少见，不做特判
  const re = new RegExp(`\\b${key}\\s*=\\s*\\{`, 'g');
  const seen = new Set<string>();
  const result: string[] = [];

  for (const match of source.matchAll(re)) {
    if (result.length >= MAX_DEPS) break;
    const braceAt = (match.index ?? 0) + match[0].length - 1;
    for (const name of readStringList(source, braceAt)) {
      const low = name.toLowerCase();
      if (seen.has(low) || result.length >= MAX_DEPS) continue;
      seen.add(low);
      result.push(name);
    }
  }

  return result;
}

/**
 * 解析 .mod 里的依赖声明。
 * 三个字段名对不上（比如作者写 dependencies）就当没有 —— 不猜别名，免得把设置项当依赖。
 */
export function parseModDependencies(source: string): ModDependency {
  if (!source) return { ...EMPTY_DEPENDENCY };
  const code = stripLuaComments(source);
  return {
    requires: pickList(code, 'require'),
    loadAfter: pickList(code, 'load_after'),
    loadBefore: pickList(code, 'load_before'),
  };
}

/** 有依赖声明的模组才进这张表，交给 checkOrder 做顺序校验 */
export function dependencyMapOf(mods: InstalledMod[]): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  for (const mod of mods) {
    // require 是硬依赖，load_after 是软排序要求，两者都意味着「必须排在我前面」
    const deps = [...mod.requires, ...mod.loadAfter];
    if (deps.length === 0) continue;
    map[mod.folder] = [...new Set(deps)];
  }
  return map;
}

/**
 * 在 require 图上找环，返回每个环的成员（按依赖方向，首尾相接）。
 *
 * 为什么要按组返回：三元环 A→B→C→A 里，只报「A 和 B 互相 require」会漏掉 C，
 * 而且这类环里的先后关系本来就不可能同时满足，顺序问题必须整体压制，
 * 否则同一个环会同时刷出「错序」和「成环」两类提示，互相打脸。
 */
function findCycleGroups(mods: Map<string, InstalledMod>): string[][] {
  const groups = new Map<string, string[]>();
  const done = new Set<string>();
  const stack: string[] = [];
  const onStack = new Set<string>();

  for (const start of mods.keys()) {
    if (done.has(start)) continue;

    const walk = (key: string): void => {
      if (onStack.has(key)) {
        const at = stack.indexOf(key);
        const loop = at >= 0 ? stack.slice(at) : [key];
        // 同一个环可能从不同起点走到多次，用「排序后拼接」当指纹去重
        const id = [...loop].sort().join('\u0000');
        if (!groups.has(id)) groups.set(id, loop);
        return;
      }
      if (done.has(key)) return;

      const mod = mods.get(key);
      if (!mod) return;

      onStack.add(key);
      stack.push(key);
      for (const dep of mod.requires) walk(dep.toLowerCase());
      stack.pop();
      onStack.delete(key);
      done.add(key);
    };

    walk(start);
  }

  return [...groups.values()];
}

/** 环内成员两两相邻的配对，用来在界面上说「谁和谁互相 require」 */
function cyclePairs(mods: Map<string, InstalledMod>): [string, string][] {
  const pairs = new Map<string, [string, string]>();
  for (const loop of findCycleGroups(mods)) {
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i];
      const b = loop[(i + 1) % loop.length];
      const id = [a, b].sort().join('\u0000');
      if (!pairs.has(id)) {
        pairs.set(id, [mods.get(a)?.folder ?? a, mods.get(b)?.folder ?? b]);
      }
    }
  }
  return [...pairs.values()];
}

/**
 * 依赖体检。只读，不改任何文件。
 *
 * 判定口径：
 * - require 缺失     → error（AML 会直接跳过加载这个 mod）
 * - require 被禁用   → error（同样不会加载）
 * - 依赖排在自己后面 → error（DML 按行顺序加载，依赖晚了等于没生效）
 * - load_after 缺失  → warn（那个 mod 没装，只是排序建议落空）
 * - 互相 require     → error（两边都别想正常加载）
 */
export function checkDependencies(mods: InstalledMod[]): DepProblem[] {
  const problems: DepProblem[] = [];
  const byFolder = new Map<string, InstalledMod>();
  for (const mod of mods) byFolder.set(mod.folder.toLowerCase(), mod);

  const posOf = (mod: InstalledMod): number | null => (mod.orderIndex === null ? null : mod.orderIndex);

  // 先把环算出来：环里的先后关系不可能同时满足，再报「错序」就是在骗用户去挪一个挪不好的位置
  const groups = findCycleGroups(byFolder);
  const groupOf = new Map<string, number>();
  groups.forEach((group, i) => group.forEach((key) => groupOf.set(key, i)));
  const sameCycle = (a: string, b: string): boolean => {
    const ga = groupOf.get(a.toLowerCase());
    return ga !== undefined && ga === groupOf.get(b.toLowerCase());
  };

  for (const mod of mods) {
    const self = posOf(mod);

    for (const dep of mod.requires) {
      const target = byFolder.get(dep.toLowerCase());
      if (!target) {
        problems.push({
          level: 'error',
          code: 'missing-require',
          mod: mod.folder,
          dep,
          message: `${mod.folder} 需要 ${dep}，但 mods 里没有这个目录`,
        });
        continue;
      }
      if (!target.enabled) {
        problems.push({
          level: 'error',
          code: 'disabled-require',
          mod: mod.folder,
          dep: target.folder,
          message: `${mod.folder} 需要 ${target.folder}，但它当前是禁用状态`,
        });
        continue;
      }
      const depPos = posOf(target);
      // 只有两边都在顺序里才谈得上先后；未登记的会由顺序页的「未登记」单独提示
      if (self !== null && depPos !== null && depPos > self && !sameCycle(mod.folder, target.folder)) {
        problems.push({
          level: 'error',
          code: 'order-violation',
          mod: mod.folder,
          dep: target.folder,
          message: `${mod.folder} 排在 ${target.folder} 前面，依赖必须先加载`,
        });
      }
    }

    for (const dep of mod.loadAfter) {
      const target = byFolder.get(dep.toLowerCase());
      if (!target) {
        problems.push({
          level: 'warn',
          code: 'load-after-missing',
          mod: mod.folder,
          dep,
          message: `${mod.folder} 希望排在 ${dep} 之后，但这个目录没装`,
        });
        continue;
      }
      const depPos = posOf(target);
      if (self !== null && depPos !== null && target.enabled && depPos > self && !sameCycle(mod.folder, target.folder)) {
        problems.push({
          level: 'error',
          code: 'order-violation',
          mod: mod.folder,
          dep: target.folder,
          message: `${mod.folder} 声明要在 ${target.folder} 之后加载，但现在排在它前面`,
        });
      }
    }
  }

  for (const [a, b] of cyclePairs(byFolder)) {
    problems.push({
      level: 'error',
      code: 'require-cycle',
      mod: a,
      dep: b,
      message: `${a} 与 ${b} 互相 require，两个都不会正常加载`,
    });
  }

  // 同一件事可能被 require 与 load_after 各报一次，去重后按「是否 error」排前面
  const seen = new Set<string>();
  return problems
    .filter((p) => {
      const id = `${p.code}\u0000${p.mod}\u0000${p.dep}`;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .sort((a, b) => (a.level === b.level ? a.mod.localeCompare(b.mod, 'zh-CN') : a.level === 'error' ? -1 : 1));
}