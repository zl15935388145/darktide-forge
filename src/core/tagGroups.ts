/**
 * 分类清单：用户「先建分类、再往上贴」的那份名字表。
 *
 * 以前分类是隐式的 —— 只有在某个模组上贴过一次，它才出现在筛选下拉里，
 * 于是每次批量归类都得凭记忆重敲一遍名字。这里把「分类」本身提成一份独立清单
 * （存 userData/tag-groups.json），列表、右键菜单、批量条都从这份清单里选，
 * 不再要求手输。
 *
 * 纯函数放这里：主进程读写文件时要清洗，渲染层预览计数也要用同一套口径，
 * 谁也别把 fs 拖给对面（同 reserved.ts 的做法）。
 */

/** 一个模组最多贴几个分类，与旧版行为保持一致 */
export const MAX_TAGS_PER_MOD = 12;

/** 分类名的最大长度（字符数） */
export const MAX_TAG_LEN = 20;

/** 清单最多多少条，防止误操作刷出几百个空分类 */
export const MAX_TAG_GROUPS = 60;

/**
 * 分类名清洗：折叠空白、去首尾、截断超长。
 * 名字是给人看的，不做大小写转换 —— 展示用原名，比较用 toLowerCase。
 */
export function normalizeTagName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_TAG_LEN);
}

/** 在列表里按「忽略大小写」找同名项，返回它的下标；没有则 -1 */
export function indexTagName(list: readonly string[], name: string): number {
  const target = name.toLowerCase();
  return list.findIndex((item) => item.toLowerCase() === target);
}

/**
 * 把「已经在用、但清单里没有」的分类并进清单。
 *
 * 老用户的 mod-tags.json 里已经有分类了，第一次升级上来清单是空的，
 * 如果直接显示空清单，等于把人家分好的类藏起来。所以读取时先合并一次：
 * 已登记的保持原顺序在前，缺的按首次出现顺序补在后面。
 */
export function mergeTagGroups(groups: readonly string[], used: readonly string[]): string[] {
  const out: string[] = [];
  for (const name of groups) {
    const clean = normalizeTagName(name);
    if (!clean) continue;
    if (indexTagName(out, clean) >= 0) continue;
    out.push(clean);
    if (out.length >= MAX_TAG_GROUPS) break;
  }
  for (const name of used) {
    if (out.length >= MAX_TAG_GROUPS) break;
    const clean = normalizeTagName(name);
    if (!clean) continue;
    if (indexTagName(out, clean) >= 0) continue;
    out.push(clean);
  }
  return out;
}

/** 统计每个分类被多少个模组用着 */
export function countTags(map: Record<string, readonly string[]>): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const tags of Object.values(map)) {
    const seen = new Set<string>();
    for (const tag of tags) {
      const key = tag.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const hit = Object.keys(counts).find((k) => k.toLowerCase() === key);
      if (hit) counts[hit] = (counts[hit] ?? 0) + 1;
      else counts[tag] = 1;
    }
  }
  return counts;
}

/**
 * 改名：清单里换掉，所有模组的标签里也跟着换。
 * 目标名已被别的分类占用时合并（去重），不让同一个概念分裂成两条。
 */
export function renameTagEverywhere(
  map: Record<string, string[]>,
  groups: readonly string[],
  from: string,
  to: string,
): { map: Record<string, string[]>; groups: string[] } {
  const target = normalizeTagName(to);
  if (!target) return { map: { ...map }, groups: [...groups] };
  const fromKey = from.toLowerCase();
  const nextMap: Record<string, string[]> = {};
  for (const [folder, tags] of Object.entries(map)) {
    const out: string[] = [];
    for (const tag of tags) {
      const name = tag.toLowerCase() === fromKey ? target : tag;
      if (indexTagName(out, name) >= 0) continue;
      out.push(name);
    }
    if (out.length > 0) nextMap[folder] = out;
  }
  const nextGroups: string[] = [];
  for (const name of groups) {
    const swapped = name === from ? target : name;
    if (indexTagName(nextGroups, swapped) >= 0) continue;
    nextGroups.push(swapped);
  }
  // 目标名原本不在清单里（比如从外面贴进来的），补到末尾
  if (target && indexTagName(nextGroups, target) < 0) nextGroups.push(target);
  return { map: nextMap, groups: nextGroups };
}

/** 删除分类：清单里去掉，同时把所有模组上的这条标签摘掉 */
export function removeTagEverywhere(
  map: Record<string, string[]>,
  groups: readonly string[],
  name: string,
): { map: Record<string, string[]>; groups: string[] } {
  const key = name.toLowerCase();
  const nextMap: Record<string, string[]> = {};
  for (const [folder, tags] of Object.entries(map)) {
    const out = tags.filter((tag) => tag.toLowerCase() !== key);
    if (out.length > 0) nextMap[folder] = out;
  }
  return { map: nextMap, groups: groups.filter((item) => item.toLowerCase() !== key) };
}