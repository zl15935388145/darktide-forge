/**
 * nxm:// 链接解析。
 *
 * 免费账号的唯一入口就在这：站点点「Mod Manager Download」时浏览器交给我们的
 * 就是这条 URL，里面带着 key 与 expires（四小时后失效），后面的下载要走它。
 *
 * 形状：nxm://warhammer40kdarktide/mods/1268/files/51234?key=xxx&expires=1765...&user_id=123
 * 变体：有些链接没有 /files/<id>（只有模组级），也有 key/expires 缺失的情况，
 * 所以这里按「能解析多少算多少」处理，缺的字段留 null，由调用方决定能不能继续。
 */

export interface NxmRequest {
  game: string;
  modId: number;
  fileId: number | null;
  key: string | null;
  expires: number | null;
  userId: string | null;
  raw: string;
}

export type NxmParse =
  | { ok: true; request: NxmRequest }
  | { ok: false; error: string };

export const DARKTIDE_DOMAIN = 'warhammer40kdarktide';

export function parseNxmUrl(input: string): NxmParse {
  const raw = (input ?? '').trim().replace(/^["']|["']$/g, '');
  if (!raw) return { ok: false, error: '链接是空的' };

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, error: '不是合法的 URL' };
  }

  if (url.protocol.toLowerCase() !== 'nxm:') {
    return { ok: false, error: `协议不对：${url.protocol.replace(':', '')}，这里只处理 nxm:` };
  }

  const game = url.hostname.toLowerCase();
  if (game !== DARKTIDE_DOMAIN) {
    return { ok: false, error: `这是 ${game || '未知游戏'} 的链接，本工具只管理《暗潮》` };
  }

  // nxm://host/mods/<id>/files/<id>；路径里的空段先清掉再判断
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts[0] !== 'mods' || !parts[1] || !/^\d+$/.test(parts[1])) {
    return { ok: false, error: `链接里没有模组编号：${url.pathname}` };
  }

  const modId = Number(parts[1]);
  let fileId: number | null = null;
  if (parts[2] === 'files' && parts[3] && /^\d+$/.test(parts[3])) fileId = Number(parts[3]);

  const params = url.searchParams;
  const expiresRaw = params.get('expires');
  const expires = expiresRaw && /^\d+$/.test(expiresRaw) ? Number(expiresRaw) : null;

  return {
    ok: true,
    request: {
      game,
      modId,
      fileId,
      key: params.get('key'),
      expires,
      userId: params.get('user_id'),
      raw,
    },
  };
}

/** expires 是 Unix 秒；没有就是 null（不代表不过期，只代表链接没带） */
export function nxmRemainingSeconds(request: Pick<NxmRequest, 'expires'>, now = Date.now()): number | null {
  if (!request.expires) return null;
  return Math.floor(request.expires - now / 1000);
}

export function describeNxmExpiry(remaining: number | null): string {
  if (remaining === null) return '链接未带有效期';
  if (remaining <= 0) return '链接已过期，回网站重新点一次下载';
  const minutes = Math.floor(remaining / 60);
  if (minutes < 60) return `${minutes} 分钟后过期`;
  return `${Math.floor(minutes / 60)} 小时后过期`;
}