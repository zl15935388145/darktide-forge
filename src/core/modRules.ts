/**
 * 社区规则表：过时模组 / 必须排最前 / 排序约束 / 互斥冲突 / 依赖。
 *
 * **规则数据不随程序分发。** 那份表由社区维护（Servo-Modquisitor 的
 * mandatory_obsolete_incompatible_dependencies.json，GPL-3.0），把它打进安装包再以
 * MIT 发布是说不通的，所以现在改成：用户在设置里自己导入一份，程序只读本机这份文件、
 * 只保留自己用得到的字段（目录名、约束、依赖、互斥），既不内嵌也不转发。
 *
 * 没有导入时的行为：全部退化成空表 —— 排序只按 .mod 里声明的 require / load_after 走，
 * 诊断少这一组提示，界面上给一条「去导入」的入口。缺数据不能等于崩掉。
 *
 * 三件必须守住的事：
 * 1. 规则表只是「提示」，不是判决。目录名对不上就当没命中，绝不因为规则表说某模组过时
 *    就自动删用户的文件。
 * 2. 大小写不敏感：Windows 文件系统本身就不区分，用户目录叫 Healthbars、规则写 healthbars 很正常。
 * 3. 规则表可能整体缺失或字段损坏（用户导错了文件、老版本写坏了），解析失败要能退化成
 *    一堆空表，而不是让整个诊断页挂掉。
 *
 * 这里没有用 zod 之类的库：结构只有五个键、都是「字符串数组」的形状，手写一遍比对
 * 多一个运行时依赖更划算，也和项目里 modDb.ts 的写法保持一致。
 */
import { isReservedFolder } from './reserved.ts';

export interface LoadOrderRule {
  before: string;
  after: string[];
}

export interface IncompatiblePair {
  mod1: string;
  mod2: string;
  type?: string;
  text?: string;
}

export interface DependencyRule {
  required: string;
  url?: string;
  dependents: string[];
}

export interface DarktideRules {
  version: string;
  obsolete_mods: string[];
  mandatory_order: string[];
  load_order: LoadOrderRule[];
  incompatible_pairs: IncompatiblePair[];
  dependencies: DependencyRule[];
}

/** 一条冲突：a / b 都装着才成立 */
export interface PairConflict {
  a: string;
  b: string;
  /** 规则表自带的中文说明；没有就现场拼一句 */
  text: string;
}

export interface RuleFindings {
  /** 装了且启用着、已被社区标记为过时的目录名 */
  obsolete: string[];
  /** 规则说必须排最前、但实际上被排到了后面的 */
  mandatoryNotFirst: string[];
  /** 规则说必须装、但没装的（只算「有已装且启用的模组依赖它」的那些） */
  missingRequired: { required: string; url: string; usedBy: string[] }[];
  /** 同时启用着的互斥模组 */
  conflicts: PairConflict[];
}

const lower = (s: string): string => s.toLowerCase();

/** 没有规则时的空表；version 为 '0' 是「没导入」的唯一判据 */
export const EMPTY_RULES: DarktideRules = {
  version: '0',
  obsolete_mods: [],
  mandatory_order: [],
  load_order: [],
  incompatible_pairs: [],
  dependencies: [],
};

function strList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && v.trim() !== '') : [];
}

/**
 * 校验并归一化规则表。
 * 只要有 version 就认为「这是一份像样的规则表」，其余字段缺哪个补空数组 ——
 * 少一条规则只会少一条提示，不值得让整个诊断页打不开。
 */
export function parseRules(raw: unknown): { ok: true; rules: DarktideRules } | { ok: false; message: string } {
  if (typeof raw !== 'object' || raw === null) return { ok: false, message: '规则表不是对象' };
  const o = raw as Record<string, unknown>;
  if (typeof o.version !== 'string' || o.version.trim() === '') {
    return { ok: false, message: '规则表缺少 version 字段' };
  }

  const loadOrder: LoadOrderRule[] = [];
  if (Array.isArray(o.load_order)) {
    for (const item of o.load_order) {
      if (typeof item !== 'object' || item === null) continue;
      const r = item as Record<string, unknown>;
      if (typeof r.before !== 'string' || r.before.trim() === '') continue;
      loadOrder.push({ before: r.before, after: strList(r.after) });
    }
  }

  const incompatible: IncompatiblePair[] = [];
  if (Array.isArray(o.incompatible_pairs)) {
    for (const item of o.incompatible_pairs) {
      if (typeof item !== 'object' || item === null) continue;
      const r = item as Record<string, unknown>;
      if (typeof r.mod1 !== 'string' || typeof r.mod2 !== 'string') continue;
      if (!r.mod1.trim() || !r.mod2.trim()) continue;
      incompatible.push({
        mod1: r.mod1,
        mod2: r.mod2,
        type: typeof r.type === 'string' ? r.type : undefined,
        text: typeof r.text === 'string' ? r.text : undefined,
      });
    }
  }

  const dependencies: DependencyRule[] = [];
  if (Array.isArray(o.dependencies)) {
    for (const item of o.dependencies) {
      if (typeof item !== 'object' || item === null) continue;
      const r = item as Record<string, unknown>;
      if (typeof r.required !== 'string' || r.required.trim() === '') continue;
      dependencies.push({
        required: r.required,
        url: typeof r.url === 'string' ? r.url : undefined,
        dependents: strList(r.dependents),
      });
    }
  }

  return {
    ok: true,
    rules: {
      version: o.version,
      obsolete_mods: strList(o.obsolete_mods),
      mandatory_order: strList(o.mandatory_order),
      load_order: loadOrder,
      incompatible_pairs: incompatible,
      dependencies,
    },
  };
}

let active: DarktideRules = EMPTY_RULES;

/** 设成当前生效的规则表；传 null 表示「用户移除了规则包」，退回空表 */
export function setActiveRules(rules: DarktideRules | null): void {
  active = rules ?? EMPTY_RULES;
}

/**
 * 当前生效的规则表。
 *
 * 没导入时返回空表而不是 null：调用方（诊断、排序、界面）都是「有多少用多少」，
 * 多一层判空只会让每个调用点都写一遍 `if (!rules)`。
 * 想知道到底导没导入，用 rulesLoaded()。
 */
export function activeRules(): DarktideRules {
  return active;
}

/** 规则表是否真的加载过（空表的 version 是 '0'） */
export function rulesLoaded(rules: DarktideRules = active): boolean {
  return rules.version !== '0';
}

/**
 * 拿「当前装了哪些目录名」和规则表对一遍。
 *
 * @param folders       mods 目录下真实存在的目录名
 * @param orderNames    顺序文件里的模组顺序（用来判断 mandatory 有没有排在最前）
 * @param enabledNames  当前处于启用状态的目录名（只有启用的互斥才算冲突）
 */
export function ruleFindings(
  rules: DarktideRules,
  folders: string[],
  orderNames: string[],
  enabledNames: string[],
): RuleFindings {
  const installed = new Set(folders.map(lower));
  const enabled = new Set(enabledNames.map(lower));

  const obsoleteSet = new Set(rules.obsolete_mods.map(lower));
  // 只看启用着的：禁用后的过时模组不会加载，不该继续挂在社区规则告警里
  // （否则点「全部禁用」后提示永远不会消失，再点一次只会得到「状态没有需要改的」）
  const obsolete = folders.filter((f) => obsoleteSet.has(lower(f)) && enabled.has(lower(f)));

  // mandatory：规则表给的是有序列表，这些模组都该排在所有非 mandatory 模组之前。
  // 判定方式：找到第一个「不是 mandatory」的模组位置，之后若还有 mandatory，就说明被插到了后面。
  //
  // dmf **不算进**这个集合：它根本不该出现在 mod_load_order.txt 里（DML 自己加载）。
  // 真出现了由 checkOrder 报 reserved-folder 错误，这里再补一句「dmf 要排最前」只会把用户
  // 往错的方向推 —— 以前就是这句话让人以为「dmf 该登记在第一行」。
  const mandatory = new Set(rules.mandatory_order.map(lower));
  const mandatoryNotFirst: string[] = [];
  // 判断「必装有没有排在最前」时不看 dmf / base：它们不该出现在顺序文件里，
  // 拿它们当分界线会让「违规出现的 dmf」把后面所有必装都误判成「没排前」。
  const orderForCheck = orderNames.filter((n) => !isReservedFolder(n));
  if (mandatory.size > 0 && orderForCheck.length > 1) {
    const firstPlain = orderForCheck.findIndex((n) => !mandatory.has(lower(n)));
    if (firstPlain >= 0) {
      for (const name of orderForCheck.slice(firstPlain)) {
        if (mandatory.has(lower(name))) mandatoryNotFirst.push(name);
      }
    }
  }

  // 依赖：只在「dependents 里有已装且启用」时才提醒，否则会满屏噪音
  const missingRequired: { required: string; url: string; usedBy: string[] }[] = [];
  for (const dep of rules.dependencies) {
    if (installed.has(lower(dep.required))) continue;
    const usedBy = dep.dependents.filter((d) => installed.has(lower(d)) && enabled.has(lower(d)));
    if (usedBy.length === 0) continue;
    missingRequired.push({ required: dep.required, url: dep.url ?? '', usedBy });
  }

  // 冲突：两个都装着、且都启用才算
  const conflicts: PairConflict[] = [];
  const seen = new Set<string>();
  for (const pair of rules.incompatible_pairs) {
    const a = lower(pair.mod1);
    const b = lower(pair.mod2);
    if (!installed.has(a) || !installed.has(b)) continue;
    if (!enabled.has(a) || !enabled.has(b)) continue;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (seen.has(key)) continue;
    seen.add(key);
    conflicts.push({
      a: pair.mod1,
      b: pair.mod2,
      text: pair.text?.trim() || `冲突：${pair.mod1} ⚔ ${pair.mod2}，两者不能同时启用。`,
    });
  }

  return { obsolete, mandatoryNotFirst, missingRequired, conflicts };
}

/**
 * 「必须排最前」的具体名单，按规则表给的位置顺序。
 *
 * **不包含 dmf**：dmf 由 DML 自己加载，不该出现在 mod_load_order.txt 里
 * （顺序文件头部第 4 条写得很清楚：不要在列表中包含 BASE 或 DMF）。
 * 以前这里把 dmf 放在首位，看着「照顾框架」，一旦顺序文件里恰好有 dmf 行，
 * 自动排序还会继续把它钉在最前面，等于替用户维持一个会让游戏起不来的状态。
 */
export function mandatoryHead(rules: DarktideRules, folders: string[]): string[] {
  const installed = new Map(folders.map((f) => [lower(f), f]));
  const head: string[] = [];
  for (const name of rules.mandatory_order) {
    const real = installed.get(lower(name));
    // 规则表里若混进 dmf / base，同样剔除
    if (real && !isReservedFolder(real) && !head.includes(real)) head.push(real);
  }
  return head;
}

/** 规则表里的排序约束，转成 autoSortMods 认识的 before/after 边 */
export function orderPairs(rules: DarktideRules): { before: string; after: string }[] {
  const pairs: { before: string; after: string }[] = [];
  for (const rule of rules.load_order) {
    for (const after of rule.after) pairs.push({ before: rule.before, after });
  }
  return pairs;
}