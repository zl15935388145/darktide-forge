/**
 * 用「最后填的那个 N 网链接」把模组详情补全。
 *
 * 为什么单开一个文件：mods 目录里一半模组没有 info.json，或者作者只写了 name、
 * 简介空着。这些信息 N 网页面上一清二楚，链接既然已经有了（用户手填 / 装完自动认领 /
 * info.json 里的 homepage），就该顺着链接把名字、作者、简介取回来，而不是让详情面板
 * 一片「未知作者」「没写 description」。
 *
 * 三条规矩，写死在合并函数里，别在别处偷偷改：
 *   1. 用户手填（mod-overrides.json）永远最高，N 网不许盖；
 *   2. 只在本地缺这一项时才补 —— 作者自己写的 name / author / description 保留原样；
 *   3. **版本号不补**。N 网给的是「最新版本」，本地是「已装版本」，两个概念混用会让
 *      「有新版」的提示自相矛盾（明明装的 1.0，列表却显示 1.2）。版本比较归更新检查管。
 */
import type { NexusMod } from './nexus.ts';
import type { InstalledMod } from './types.ts';

/** 一条 N 网详情，落盘缓存在 %APPDATA%/darktide-forge/nexus-meta.json */
export interface ModNetDetail {
  /** 这条详情是拿哪个编号查的；用户改了链接就对不上了，视为过期 */
  modId: number;
  name: string | null;
  author: string | null;
  /** N 网叫 summary，对应界面上的「简介」 */
  summary: string | null;
  /** 最新版本，只用于「最新版本」列与更新检查，不写进已装版本 */
  version: string | null;
  pictureUrl: string | null;
  /** 抓到的时间戳，TTL 判断用 */
  at: number;
}

/** 详情变化很慢（作者改简介是低频事件），30 天足够；要立刻刷新就改链接触发重查 */
export const NET_DETAIL_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** 从接口返回的 NexusMod 收敛成缓存条目，字段长度与扫盘口径一致 */
export function netDetailFromNexus(mod: NexusMod, at = Date.now()): ModNetDetail {
  return {
    modId: mod.id,
    name: mod.name ? mod.name.slice(0, 120) : null,
    author: mod.author ? mod.author.slice(0, 120) : null,
    summary: mod.summary ? mod.summary.slice(0, 2000) : null,
    version: mod.version ? mod.version.slice(0, 40) : null,
    pictureUrl: mod.pictureUrl,
    at,
  };
}

function boundedText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

/**
 * 「去挑」候选本身就来自一次 N 网搜索，带着名字 / 作者 / 简介 / 版本 / 封面。
 * 用户点「关联」时把这条候选数据直接收敛成详情缓存，后续刷新就不用再按编号重查一遍接口；
 * 手填编号没有候选数据，仍走原来的按编号查询。编号对不上或缺少名字时返回 null，交给旧路径。
 */
export function netDetailFromCandidate(seed: unknown, modId: number, at = Date.now()): ModNetDetail | null {
  if (!seed || typeof seed !== 'object' || !Number.isSafeInteger(modId) || modId <= 0) return null;
  const o = seed as Record<string, unknown>;
  if (Number(o.modId) !== modId) return null;
  const name = boundedText(o.name, 120);
  if (!name) return null;
  const rawPicture = typeof o.pictureUrl === 'string' ? o.pictureUrl.trim() : '';
  const pictureUrl = /^https?:\/\//i.test(rawPicture) ? rawPicture : null;
  return {
    modId,
    name,
    author: boundedText(o.author, 120),
    summary: boundedText(o.summary, 2000),
    version: boundedText(o.version, 40),
    pictureUrl,
    at,
  };
}

/** 缓存还能用吗：编号必须是同一个（用户改过链接就重查），且在 TTL 内 */
export function netDetailUsable(
  detail: ModNetDetail | null | undefined,
  modId: number,
  now = Date.now(),
): detail is ModNetDetail {
  if (!detail) return false;
  if (detail.modId !== modId) return false;
  if (!Number.isFinite(detail.at) || detail.at <= 0) return false;
  return now - detail.at < NET_DETAIL_TTL_MS;
}

/**
 * 把 N 网详情补到扫盘结果上。返回新对象，不改原对象（列表里还引用着它）。
 *
 * 幂等：拿同一份 detail 反复合并结果不变，所以「扫盘先用缓存合一次、网络回来再合一次」
 * 不会叠出脏数据。
 */
export function mergeNetDetail(
  mod: InstalledMod,
  net: ModNetDetail | null | undefined,
): InstalledMod & { fromNet: string[] } {
  if (!net) return { ...mod, fromNet: [...(mod.fromNet ?? [])] };

  const overridden = new Set(mod.overridden ?? []);
  const fromNet = new Set(mod.fromNet ?? []);
  const next = { ...mod } as InstalledMod & Record<string, unknown>;

  // 名字：只有「拿目录名顶」的时候才换成 N 网的；作者写过的名字不覆盖
  if (!overridden.has('name') && net.name && mod.nameSource === 'folder') {
    next['name'] = net.name;
    fromNet.add('name');
  }

  if (!overridden.has('author') && !mod.author && net.author) {
    next['author'] = net.author;
    fromNet.add('author');
  }

  if (!overridden.has('description') && !mod.description && net.summary) {
    next['description'] = net.summary;
    fromNet.add('description');
  }

  return { ...(next as InstalledMod), fromNet: [...fromNet] };
}