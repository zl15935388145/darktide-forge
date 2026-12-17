/**
 * 自动排序：按作者在 .mod 里声明的依赖关系，算出一个所有约束都满足的加载顺序。
 *
 * 三条硬规则（违反任何一条都会把用户的东西弄坏）：
 * 1. 没声明依赖的模组不重排。它们的相对位置是用户自己的习惯（哪个 HUD 盖哪个），
 *    算法没有理由去动。实现方式是用「原始下标」做拓扑排序的稳定 tie-break。
 * 2. 成环时整体放弃，不输出「差不多」的顺序。半对的顺序比原样更难排查。
 * 3. 只负责排序，不负责修环 —— 环要靠用户自己决定谁先谁后（或作者改 .mod）。
 *
 * 依赖语义（AML 约定，DML 自身没有依赖机制）：
 * - require dep      → dep 必须在本模组之前（硬依赖）
 * - load_after dep   → dep 必须在本模组之前（软建议，但既然声明了就当约束）
 * - load_before dep  → dep 必须在本模组之后
 */

export interface SortNode {
  /** 目录名，跟 mod_load_order.txt 里写的名字对得上 */
  name: string;
  requires: string[];
  loadAfter: string[];
  loadBefore: string[];
}

export interface SortMove {
  name: string;
  /** 原位置（1 开始，给界面用） */
  from: number;
  to: number;
}

export interface AutoSortResult {
  ok: boolean;
  /** 新的模组顺序；ok 为 false 时是空数组，别拿去用 */
  order: string[];
  /** 位置发生变化了的模组，按新顺序排列 */
  moved: SortMove[];
  /** 互相依赖成环、导致排不下去的模组 */
  cycles: string[];
  /** 被引用但没有登记在顺序文件里的名字（可能没装，也可能装了没登记） */
  missing: string[];
  /**
   * missing 按「谁声明的」分组：谁缺了哪几个前置。
   * 只报一句「N 个模组声明了 M 条依赖但都没装」，用户不知道该装什么，这里必须能落到名字。
   */
  missingBy: { name: string; deps: string[] }[];
  /** 真正参与排序的约束条数（两端都在顺序文件里的边） */
  constraints: number;
  /** 其中来自社区规则表的条数（.mod 里没写、但社区约定必须满足的先后） */
  ruleConstraints?: number;
  /** 被钉在最前面、没参与排序的名字 */
  pinned?: string[];
  /** 作者声明的依赖总条数，含指向没装模组的那些 */
  declared: number;
  /** 声明了至少一条依赖的模组个数 */
  declarers: number;
  /** 失败或无需改动时的一句话说明 */
  reason?: string;
}

/**
 * @param orderNames 顺序文件里当前的模组顺序（不含注释、空行）
 * @param nodes      扫盘得到的依赖声明；不在 orderNames 里的会被忽略
 * @param ruleEdges  社区规则表里的 before → after 约束（可选）。.mod 里没写、
 *                   但「大家都这么装」的先后关系靠它补进来；两端都得在顺序文件里才算数
 * @param pinHead    必须排在最前面的名字（dmf 与规则表里的必装）。传了就按这个顺序
 *                   整体前置，不参与拓扑排序 —— 它们的先后是硬规定，不是算出来的
 */
export function autoSortMods(
  orderNames: string[],
  nodes: SortNode[],
  ruleEdges: { before: string; after: string }[] = [],
  pinHead: string[] = [],
): AutoSortResult {
  const lower = (s: string): string => s.toLowerCase();

  if (orderNames.length < 2) {
    return {
      ok: true,
      order: [...orderNames],
      moved: [],
      cycles: [],
      missing: [],
      missingBy: [],
      constraints: 0,
      ruleConstraints: 0,
      pinned: [],
      declared: 0,
      declarers: 0,
      reason: '只有一个模组，不需要排序',
    };
  }

  // 依赖声明按小写索引；顺序文件里的名字保持原样（用户可能写的大小写和目录不一致）
  const byName = new Map<string, SortNode>();
  for (const node of nodes) byName.set(lower(node.name), node);

  const indexOf = new Map<string, number>();
  orderNames.forEach((name, i) => {
    if (!indexOf.has(lower(name))) indexOf.set(lower(name), i);
  });

  // 钉在最前面的（dmf / 规则表必装）：从池子里摘出来，最后原样拼回最前面
  const pinned: string[] = [];
  const pinnedKeys = new Set<string>();
  for (const name of pinHead) {
    const key = lower(name);
    if (!indexOf.has(key) || pinnedKeys.has(key)) continue;
    pinnedKeys.add(key);
    pinned.push(orderNames[indexOf.get(key)!]);
  }
  const pool = orderNames.filter((name) => !pinnedKeys.has(lower(name)));

  const edges = new Map<string, Set<string>>();
  const indegree = new Map<string, number>();
  for (const name of pool) {
    edges.set(lower(name), new Set());
    indegree.set(lower(name), 0);
  }

  const missing = new Set<string>();
  /** missing 反过来按模组归档：谁缺了哪几个前置。同一个名字只记一次 */
  const missingBy = new Map<string, string[]>();
  const noteMissing = (owner: string, dep: string): void => {
    missing.add(dep);
    const key = lower(owner);
    const list = missingBy.get(key) ?? [];
    if (list.some((d) => lower(d) === lower(dep))) return;
    list.push(dep);
    missingBy.set(key, list);
  };
  /** 真正进了图的边。指向没装模组的声明不算 —— 它们排不了任何东西 */
  let constraints = 0;
  /** 其中来自社区规则表的条数 */
  let ruleConstraints = 0;
  /** 作者声明的依赖总条数（含指向没装的），只用来说清楚「为什么没动」 */
  let declared = 0;
  /** 声明了依赖的模组个数 */
  let declarers = 0;
  const addEdge = (from: string, to: string, fromRule = false): void => {
    const a = lower(from);
    const b = lower(to);
    if (!indexOf.has(a) || !indexOf.has(b) || a === b) return;
    // 钉住的模组不参与排序，跨过它的边没有意义
    if (pinnedKeys.has(a) || pinnedKeys.has(b)) return;
    const set = edges.get(a)!;
    if (set.has(b)) return;
    set.add(b);
    indegree.set(b, (indegree.get(b) ?? 0) + 1);
    constraints++;
    if (fromRule) ruleConstraints++;
  };

  for (const name of pool) {
    const node = byName.get(lower(name));
    if (!node) continue;
    if (node.requires.length + node.loadAfter.length + node.loadBefore.length > 0) declarers++;
    declared += node.requires.length + node.loadAfter.length + node.loadBefore.length;

    for (const dep of node.requires) {
      if (!indexOf.has(lower(dep))) noteMissing(name, dep);
      addEdge(dep, name);
    }
    for (const dep of node.loadAfter) {
      if (!indexOf.has(lower(dep))) noteMissing(name, dep);
      addEdge(dep, name);
    }
    for (const dep of node.loadBefore) {
      if (!indexOf.has(lower(dep))) noteMissing(name, dep);
      addEdge(name, dep);
    }
  }

  // 社区规则表的 before → after：两端都在顺序文件里才成边，缺的按「没装」处理，不报 missing
  for (const rule of ruleEdges) addEdge(rule.before, rule.after, true);

  // 稳定 Kahn：每轮在入度为 0 的候选里挑「原始位置最靠前」的那个。
  // 这是第 1 条规则的实现 —— 无依赖关系的模组永远保持原有先后。
  const result: string[] = [...pinned];
  const done = new Set<string>();
  for (let step = 0; step < pool.length; step++) {
    let pick: string | null = null;
    let pickIndex = Number.MAX_SAFE_INTEGER;
    for (const name of pool) {
      const key = lower(name);
      if (done.has(key)) continue;
      if ((indegree.get(key) ?? 0) !== 0) continue;
      const idx = indexOf.get(key) ?? Number.MAX_SAFE_INTEGER;
      if (idx < pickIndex) {
        pick = key;
        pickIndex = idx;
      }
    }
    if (pick === null) break;

    done.add(pick);
    result.push(orderNames[pickIndex]);
    for (const next of edges.get(pick) ?? []) {
      indegree.set(next, (indegree.get(next) ?? 1) - 1);
    }
  }

  if (done.size < pool.length) {
    // 剩下的是参与环的模组（自己卡在自己身上，或互相卡住）
    const cycles = pool.filter((name) => !done.has(lower(name)));
    return {
      ok: false,
      order: [],
      moved: [],
      cycles,
      missing: [...missing],
      missingBy: [...missingBy].map(([key, deps]) => ({
        name: orderNames[indexOf.get(key)!] ?? key,
        deps,
      })),
      constraints,
      ruleConstraints,
      pinned,
      declared,
      declarers,
      reason: `${cycles.length} 个模组互相依赖成环，需要人工决定顺序`,
    };
  }

  const moved: SortMove[] = [];
  result.forEach((name, newIndex) => {
    const oldIndex = indexOf.get(lower(name)) ?? newIndex;
    if (oldIndex !== newIndex) moved.push({ name, from: oldIndex + 1, to: newIndex + 1 });
  });

  return {
    ok: true,
    order: result,
    moved,
    cycles: [],
    missing: [...missing],
    missingBy: [...missingBy].map(([key, deps]) => ({
      name: orderNames[indexOf.get(key)!] ?? key,
      deps,
    })),
    constraints,
    ruleConstraints,
    pinned,
    declared,
    declarers,
    reason: moved.length === 0 ? idleReason(constraints, ruleConstraints, declared, declarers) : undefined,
  };
}

/**
 * 「不用动」有三种完全不同的原因，界面上必须分开说，否则用户会以为排序坏了：
 * 一条依赖都没声明 / 声明了但指向的模组都没装 / 有约束但当前顺序已经满足。
 */
function idleReason(constraints: number, ruleConstraints: number, declared: number, declarers: number): string {
  if (constraints > 0) {
    const fromRule = ruleConstraints > 0 ? `（其中 ${ruleConstraints} 条来自社区规则表）` : '';
    return `已满足全部 ${constraints} 条先后约束${fromRule}，没有需要移动的模组`;
  }
  if (declared > 0) {
    return `${declarers} 个模组声明了 ${declared} 条依赖，但指向的模组都没装，没有可调整的约束`;
  }
  return '没有模组声明依赖，顺序保持原样';
}