/**
 * 社区规则表：过时模组 / 必须排最前 / 排序约束 / 互斥冲突 / 依赖。
 *
 * 数据来源是暗潮社区维护的一份规则清单（Servo-Modquisitor, xsSplater, Nexus #139
 * 随包分发的 mandatory_obsolete_incompatible_dependencies.json）。
 * 只保留事实性字段：模组目录名、排序约束、互斥组合、依赖关系；
 * 上游的说明文字不复制，冲突提示在这里按模板拼中文（见 ruleFindings）。
 *
 * 三件必须守住的事：
 * 1. 规则表只是「提示」，不是判决。目录名对不上就当没命中，绝不因为规则表说某模组过时
 *    就自动删用户的文件。
 * 2. 大小写不敏感：Windows 文件系统本身就不区分，用户目录叫 Healthbars、规则写 healthbars 很正常。
 * 3. 规则表可能整体缺失或字段损坏（我打包漏了、用户改坏了），解析失败要能退化成一堆空表，
 *    而不是让整个诊断页挂掉。
 *
 * 这里没有用 zod 之类的库：结构只有五个键、都是「字符串数组」的形状，手写一遍比对
 * 多一个运行时依赖更划算，也和项目里 modDb.ts 的写法保持一致。
 */
import { DARKTIDE_RULES } from './data/darktide-rules.ts';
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
  /** 装了但已被社区标记为过时的目录名 */
  obsolete: string[];
  /** 规则说必须排最前、但实际上被排到了后面的 */
  mandatoryNotFirst: string[];
  /** 规则说必须装、但没装的（只算「有已装且启用的模组依赖它」的那些） */
  missingRequired: { required: string; url: string; usedBy: string[] }[];
  /** 同时启用着的互斥模组 */
  conflicts: PairConflict[];
}

const lower = (s: string): string => s.toLowerCase();

const EMPTY: DarktideRules = {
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

let cached: DarktideRules | null = null;

/** 内置规则表：随程序分发，用户不用手动导入。解析失败时返回空表而不是 null，调用方少一层判空 */
export function builtinRules(): DarktideRules {
  if (cached) return cached;
  const parsed = parseRules(DARKTIDE_RULES);
  cached = parsed.ok ? parsed.rules : EMPTY;
  return cached;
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
  const obsolete = folders.filter((f) => obsoleteSet.has(lower(f)));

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