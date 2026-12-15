/**
 * nxm 下载闭环里能脱离 Electron 测的部分：拼直链请求、解析返回、认文件名。
 *
 * 真正的写盘与进度上报留在主进程，这里只做纯函数，
 * 因为「会员才给直链」「文件名可能带 UTF-8 编码」这些分支最值得测。
 */
import { DARKTIDE_GAME, nexusUrl } from './nexus.ts';
import { sanitizeSegment } from './pathGuard.ts';

/** v1 的直链接口：会员返回 [{ name, URI }]，免费账号直接 403 */
export function downloadLinkUrl(modId: number, fileId: number, key: string | null, expires: number | null): string {
  const params: Record<string, string | number> = {};
  if (key) params['key'] = key;
  if (expires) params['expires'] = expires;
  return nexusUrl(`/games/${DARKTIDE_GAME}/mods/${modId}/files/${fileId}/download_link.json`, params);
}

/** 模组文件页：免费账号拿不到直链时，把用户带到能点「Slow download」的地方 */
export function modFilePageUrl(modId: number, fileId: number | null): string {
  const base = `https://www.nexusmods.com/${DARKTIDE_GAME}/mods/${modId}?tab=files`;
  return fileId ? `${base}&file_id=${fileId}` : base;
}

export interface DownloadTarget {
  uri: string;
  name: string | null;
}

/**
 * 免费账号的 403 文案是固定的（premium users only），
 * 用它区分「会员专享」和「key 失效」两类 403，别都笼统说成没权限。
 */
export function isPremiumOnly(status: number, body: string): boolean {
  return status === 403 && /premium/i.test(body);
}

/** 接口可能给数组也可能给单个对象，字段名是 URI（大写） */
export function pickDownloadUri(json: unknown): DownloadTarget | null {
  const first = Array.isArray(json) ? json[0] : json;
  if (!first || typeof first !== 'object') return null;
  const o = first as Record<string, unknown>;
  const uri = o['URI'] ?? o['uri'];
  if (typeof uri !== 'string' || !/^https?:\/\//i.test(uri)) return null;
  const name = o['name'];
  return { uri, name: typeof name === 'string' && name.trim() !== '' ? name.trim() : null };
}

/** Content-Disposition 里既有 filename="x.zip" 也有 filename*=UTF-8''x.zip，后者优先 */
export function fileNameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const encoded = /filename\*=(?:UTF-8|utf-8)''([^;]+)/.exec(header);
  if (encoded) {
    try {
      return decodeURIComponent(encoded[1].trim().replace(/^"|"$/g, ''));
    } catch {
      return null;
    }
  }
  const plain = /filename="?([^";]+)"?/.exec(header);
  return plain ? plain[1].trim() : null;
}

/**
 * 写盘前的最后一道：去掉路径分隔符、Windows 非法字符、保留设备名和尾随点空格，
 * 别让响应头决定文件落在哪。规则统一走 pathGuard，跟归档条目用同一套标准。
 */
export function safeArchiveName(name: string | null, fallback: string): string {
  const cleaned = sanitizeSegment(name ?? '', '');
  if (!cleaned) return fallback;
  return cleaned.toLowerCase().endsWith('.zip') ? cleaned : `${cleaned}.zip`;
}

export interface ArchiveNameInfo {
  modName: string;
  modId: number;
  version: string | null;
}

/**
 * Nexus 给的文件名自带身份：`<模组名> <模组号> <版本> <ISO时间> <随机串>.zip`
 * 例：`True Level 156 1.13.0 2026-12-08T03-03Z pRus3RlRB.zip`
 *
 * 浏览器扩展拦下来的文件只剩这个名字，靠它把「哪个模组、哪个版本」找回来，
 * 解析不出来就返回 null，任务照样能建，只是不带模组身份。
 */
export function parseNexusArchiveName(fileName: string): ArchiveNameInfo | null {
  const base = (fileName ?? '').split(/[\\/]/).pop() ?? '';
  const stem = base.replace(/\.zip$/i, '').trim();
  if (!stem) return null;

  // 用「空格 + 纯数字 + 空格」定位模组号，前面的都是模组名（可能自带空格）
  const match = /^(.*?)\s(\d{1,7})\s/.exec(stem);
  if (!match) return null;

  const modName = match[1].trim();
  const modId = Number(match[2]);
  if (!modName || !Number.isInteger(modId) || modId <= 0) return null;

  const rest = stem.slice(match[0].length).trim();
  // 剩余部分的第一段是版本号；后面是时间戳与随机串，不参与判断
  const version = rest.split(/\s+/)[0] ?? '';
  return { modName, modId, version: version && !/^\d{4}-\d{2}-\d{2}T/.test(version) ? version : null };
}