/**
 * 从 mod 的 info.json 里那条 homepage 链接反推 N 网模组编号。
 *
 * 为什么需要：更新检查原本只认 `.forge-source.json`（工具自己下载安装时写的来源记录），
 * 但绝大多数模组是人手动解压进 mods 目录的，没有这份记录。这些模组的 info.json 里
 * 通常写着 homepage，形如：
 *   https://www.nexusmods.com/warhammer40kdarktide/mods/14
 *   https://www.nexusmods.com/warhammer40kdarktide/mods/14?tab=description
 *   https://www.nexusmods.com/warhammer40kdarktide/mods/14/files
 * 编号就在里面，白放着不用，用户还得自己上网页看版本。
 */

/** 暗潮在 N 网的路径段；别的游戏的 mod 编号会撞车，所以只认这一个 */
export const DARKTIDE_SLUG = 'warhammer40kdarktide';

/**
 * 解析 homepage → modId。
 * 只认 nexusmods.com 域名下 `<game>/mods/<数字>` 这一种写法；其他链接（作者自己的 GitHub、
 * 论坛帖、N 网别的东西）一律返回 null，宁可查不了也不要查错模组。
 */
export function modIdFromHomepage(homepage: string | null | undefined): number | null {
  const raw = (homepage ?? '').trim();
  if (!raw) return null;

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

  // 域名必须是 nexusmods.com 或其子域（www. / next. 这类镜像写法都放行）
  const host = url.hostname.toLowerCase();
  if (host !== 'nexusmods.com' && !host.endsWith('.nexusmods.com')) return null;

  const segments = url.pathname
    .split('/')
    .map((part) => part.trim())
    .filter((part) => part !== '');
  // 正常是 [game, 'mods', id]；少数老链接省掉游戏段，是 ['mods', id]
  const modsAt = segments.findIndex((part) => part.toLowerCase() === 'mods');
  if (modsAt < 0) return null;

  // 有游戏段就必须是暗潮，否则是别的游戏的编号，拿着去查会查成别的模组
  if (modsAt > 0 && segments[modsAt - 1].toLowerCase() !== DARKTIDE_SLUG) return null;
  if (segments.length <= modsAt + 1) return null;

  const idPart = segments[modsAt + 1];
  if (!/^\d+$/.test(idPart)) return null; // /mods/category/xxx 这类不是模组页
  const id = Number(idPart);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * 解析用户在「关联 N 网」输入框里填的东西。能接受三种写法：
 *   https://www.nexusmods.com/warhammer40kdarktide/mods/8
 *   www.nexusmods.com/warhammer40kdarktide/mods/8   （从地址栏复制常漏协议）
 *   8                                               （只填编号）
 * 认不出、或者是别的游戏的链接，一律返回 null —— 宁可让用户改，也不要绑到错的模组上。
 */
export function parseModIdInput(input: string | null | undefined): number | null {
  const raw = (input ?? '').trim();
  if (!raw) return null;
  if (/^\d+$/.test(raw)) {
    const id = Number(raw);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  }
  const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  return modIdFromHomepage(withProtocol);
}

/** 规范的模组页地址：存盘、打开网页、拼文件页都用这一个，不落用户原样输入 */
export function modPageUrl(modId: number): string {
  return `https://www.nexusmods.com/${DARKTIDE_SLUG}/mods/${modId}`;
}