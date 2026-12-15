/**
 * 装完新模组后「按名字自动认领 N 网页面编号」的判定逻辑。
 *
 * 背景：刚拖进来的 zip 里只有一个 `mods/<目录名>`，既没有 info.json 的 homepage，
 * 也没人给它填过编号。用户要么永远看不到「可更新」，要么只能一个个手动搜、手动贴。
 *
 * 规则（用户定的，不要自作聪明放宽）：
 * - 搜索结果**只有一条** → 就认定是它，把编号写进 mod-links.json
 * - 搜索结果**多于一条** → 留空。宁可不填，也不能把「保证武器切换」关联到别的模组上：
 *   关联错了，点「更新到 x.y」会拿别人的包覆盖掉这个模组，是实打实的数据损坏
 * - 一条都没有 → 留空
 *
 * 这里的函数只做判定，不碰网络也不碰磁盘 —— 让「唯一才认领」这条规则可以被
 * 单元测试钉住，将来想改放宽条件时至少得先改测试。
 */

export interface AutoLinkCandidate {
  modId: number;
  name: string;
}

export type AutoLinkOutcome = 'linked' | 'ambiguous' | 'empty' | 'no-keyword';

export interface AutoLinkDecision {
  /** 认领到的页面；只有 outcome === 'linked' 时非 null */
  link: AutoLinkCandidate | null;
  outcome: AutoLinkOutcome;
  /** N 网报的总命中数（不是本页条数） */
  total: number;
  /** 给日志/提示用的一句话 */
  reason: string;
}

/**
 * @param keyword 已经洗过的搜索词（见 core/searchQuery.ts）
 * @param total   N 网返回的 totalCount
 * @param mods    本页拿到的候选（一般取前几条，够判断唯一性就行）
 */
export function decideAutoLink(
  keyword: string,
  total: number,
  mods: readonly AutoLinkCandidate[],
): AutoLinkDecision {
  if (!keyword.trim()) {
    return { link: null, outcome: 'no-keyword', total: 0, reason: '没有可搜索的名字' };
  }

  // totalCount 比本页条数可靠：分页时 nodes 只有一页，total 才是真正的命中数
  if (total !== 1) {
    if (total <= 0) return { link: null, outcome: 'empty', total: 0, reason: 'N 网上搜不到同名模组' };
    return {
      link: null,
      outcome: 'ambiguous',
      total,
      reason: `搜到 ${total} 个结果，留着让你自己挑`,
    };
  }

  const only = mods[0];
  if (!only || !Number.isSafeInteger(only.modId) || only.modId <= 0) {
    // totalCount 说 1，但本页没解析出编号：数据对不上，按「不认领」处理
    return { link: null, outcome: 'empty', total, reason: '搜索结果解析不出模组编号' };
  }

  return {
    link: { modId: only.modId, name: only.name },
    outcome: 'linked',
    total: 1,
    reason: `只有一条结果「${only.name}」，直接关联`,
  };
}

/**
 * 搜索用哪个名字：优先 info.json 里的英文原名，其次目录名。
 * 名字整串是中文（有些模组的 info.json 被汉化过）时 N 网搜不到，退回目录名再洗一次。
 */
export function searchNameFor(mod: { name: string; folder: string }): string {
  const name = mod.name?.trim() ?? '';
  if (name && /[A-Za-z0-9]/.test(name)) return name;
  return mod.folder;
}