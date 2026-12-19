/**
 * 「自动补全 N 网链接」搜过但没匹配到结果的目录记录。
 *
 * 为什么单独记一份：
 * - 不记的话，这些模组和「还没搜过」的未关联模组长得一模一样，用户点完「补全」也看不出
 *   到底哪几个是 N 网真搜不到，哪几个只是还没轮到。
 * - 记在 mod-links.json 里会破坏「目录 → 有效编号」的约定，所以像 auto-link-picks.json
 *   一样单独落一份，格式坏掉时整份当空处理，不影响扫描和其它功能。
 */
import { isSafeFolderName } from './scanMods.ts';

export interface LinkMiss {
  /** mods 下的目录名（保留扫描时的原始大小写） */
  folder: string;
  /** 实际拿去 N 网搜索的关键词（可能经过驼峰拆词） */
  keyword: string;
  /** 最近一次确认没结果的时刻 */
  at: number;
}

/** 解析自动关联「无结果」文件；坏行只丢自己，绝不抛错 */
export function parseLinkMisses(raw: string | null): LinkMiss[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as { items?: unknown };
    if (!Array.isArray(parsed.items)) return [];
    const byFolder = new Map<string, LinkMiss>();
    for (const value of parsed.items) {
      const item = value as { folder?: unknown; keyword?: unknown; at?: unknown };
      const folder = typeof item?.folder === 'string' ? item.folder.trim() : '';
      if (!isSafeFolderName(folder)) continue;
      const keyword = typeof item?.keyword === 'string' ? item.keyword.trim().slice(0, 160) : '';
      const at = typeof item?.at === 'number' && Number.isFinite(item.at) ? item.at : 0;
      const key = folder.toLowerCase();
      const prev = byFolder.get(key);
      // 同一个目录（忽略大小写）有多条时，只保留最近确认的那条
      if (prev && prev.at > at) continue;
      byFolder.set(key, { folder, keyword, at });
    }
    return [...byFolder.values()];
  } catch {
    return [];
  }
}

/** 给自动补全结果汇总用：同目录重复记录以最新一次为准 */
export function mergeLinkMiss(
  items: readonly LinkMiss[],
  next: LinkMiss,
): LinkMiss[] {
  const key = next.folder.toLowerCase();
  const out = items.filter((item) => item.folder.toLowerCase() !== key);
  out.push(next);
  return out;
}