/**
 * 「按中文原句查英文」的最小匹配器。
 *
 * 提示语和日志正文都不走 vue-i18n 的 key：它们散在几百个调用点上，
 * 而且大量是现场拼出来的句子。这里把「中文模板 → 英文模板」编译成正则，
 * 命中就替换，没命中就原样返回 —— 界面最多出现一句中文，不会出现空串。
 */

export interface Matcher {
  /** 整句匹配；命中返回英文，未命中返回 null */
  (text: string): string | null;
}

/** 把 {n} 点位编译成捕获组，其余字符按字面量转义 */
export function compilePattern(zh: string): { re: RegExp; weight: number } {
  let pattern = '';
  let weight = 0;
  let i = 0;
  while (i < zh.length) {
    const slot = /^\{(\d)\}/.exec(zh.slice(i));
    if (slot) {
      pattern += '(.*?)';
      i += slot[0].length;
      continue;
    }
    pattern += zh[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    weight++;
    i++;
  }
  return { re: new RegExp(`^${pattern}$`), weight };
}

/**
 * 词表 → 匹配函数。
 * 按字面量长度从长到短试：长句更具体，「已把 X 移到 Y 前面」必须比
 * 「已把 X 移到最前面」先命中，否则后半句会被当成模组名吃掉。
 */
export function makeMatcher(entries: Record<string, string>): Matcher {
  const rules = Object.entries(entries)
    .map(([zh, en]) => ({ ...compilePattern(zh), en }))
    .sort((a, b) => b.weight - a.weight);

  return (text: string): string | null => {
    const raw = text.trim();
    if (!raw) return null;
    for (const rule of rules) {
      const m = rule.re.exec(raw);
      if (!m) continue;
      return rule.en.replace(/\{(\d)\}/g, (_all, idx: string) => m[Number(idx) + 1] ?? '');
    }
    return null;
  };
}