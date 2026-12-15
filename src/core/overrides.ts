/**
 * 模组信息的手动覆盖。
 *
 * 为什么需要：一部分模组没有 info.json，作者把元数据只写在 .mod 的字面量里，
 * 甚至干脆不写 —— dmf 就是这样，本地连版本号都没有，更新检查只能回一句「版本未知」。
 * 这些信息用户其实是知道的（N 网页面上一眼就能看到），让他填一次就好。
 *
 * 只覆盖"展示与比对"用的四个字段，绝不碰 folder / 路径 / 文件数这些从磁盘扫出来的事实。
 * 覆盖存在 AppData（mod-overrides.json），不进 mods 目录，覆盖安装、清空模组都不会丢。
 */
import type { InstalledMod } from './types.ts';

export interface ModOverride {
  name?: string;
  version?: string;
  author?: string;
  description?: string;
}

export type OverridableField = keyof ModOverride;

export const OVERRIDE_FIELDS: OverridableField[] = ['name', 'version', 'author', 'description'];

/** 每个字段的长度上限，和扫盘时的截断保持一致，避免手填的比作者写的还离谱 */
export const OVERRIDE_LIMITS: Record<OverridableField, number> = {
  name: 120,
  version: 40,
  author: 120,
  description: 2000,
};

/** 去掉换行与控制字符：这些字段都是单行展示的，粘进来一大段会把界面顶变形 */
function tidy(value: string): string {
  return value
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 校验一条从界面或磁盘来的覆盖。
 * 认不出的字段丢掉，空值当成"没填"，超长按上限截断（不报错，截断比丢整条更友好）。
 */
export function normalizeOverride(input: unknown): ModOverride {
  const out: ModOverride = {};
  if (!input || typeof input !== 'object') return out;
  const raw = input as Record<string, unknown>;
  for (const field of OVERRIDE_FIELDS) {
    const value = raw[field];
    if (typeof value !== 'string') continue;
    const text = tidy(value).slice(0, OVERRIDE_LIMITS[field]);
    if (text) out[field] = text;
  }
  return out;
}

/** 四个字段全空就等于没有覆盖，存盘时把这一条删掉，别留空对象 */
export function isEmptyOverride(override: ModOverride | null | undefined): boolean {
  if (!override) return true;
  return OVERRIDE_FIELDS.every((field) => {
    const value = override[field];
    return typeof value !== 'string' || value.trim() === '';
  });
}

/** 把覆盖套到扫盘结果上。返回新对象，不改原对象（列表里还引用着它） */
export function applyOverride(
  mod: InstalledMod,
  override: ModOverride | null | undefined,
): InstalledMod & { overridden: OverridableField[] } {
  const overridden: OverridableField[] = [];
  if (!override) return { ...mod, overridden };
  // 改之前先把原值记下来：编辑弹窗要摆「原名：xxx」对照，用户改完还能看见原来是什么
  const origin = { name: mod.name, version: mod.version, author: mod.author, description: mod.description };
  // 四个字段的值类型都是 string（部分允许 null），索引赋值这里放宽类型再收紧
  const next = { ...mod } as InstalledMod & Record<string, unknown>;
  for (const field of OVERRIDE_FIELDS) {
    const value = override[field];
    if (typeof value !== 'string' || !value.trim()) continue;
    next[field] = value;
    overridden.push(field);
  }
  return { ...(next as InstalledMod), overridden, origin };
}