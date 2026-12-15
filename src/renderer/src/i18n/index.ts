/**
 * 界面语言：检测、注册、切换。
 *
 * 只做三件事：
 * 1. 决定用哪套文案（设置里选的 > 系统语言）；
 * 2. 把 vue-i18n 实例给整个应用用；
 * 3. 切换时同步 <html lang>，让字体与断行规则跟着变。
 */
import { createI18n } from 'vue-i18n';
import zh from './zh';
import en from './en';

export type LangCode = 'zh' | 'en';
export type LangSetting = 'auto' | LangCode;

/** 系统语言：中文（含 zh-TW / zh-HK）当中文，其余一律英文 */
export function detectSystemLang(): LangCode {
  const raw = (globalThis.navigator?.language ?? 'zh').toLowerCase();
  return raw.startsWith('zh') ? 'zh' : 'en';
}

export function resolveLang(setting: LangSetting | undefined): LangCode {
  if (setting === 'zh' || setting === 'en') return setting;
  return detectSystemLang();
}

export const i18n = createI18n({
  legacy: false,
  locale: 'zh',
  // 英文缺条目时回落到中文，总比在界面上露出键名好
  fallbackLocale: 'zh',
  messages: { zh, en },
});

/** 应用语言：切 vue-i18n 的 locale 并同步 html lang */
export function applyLang(setting: LangSetting | undefined): LangCode {
  const lang = resolveLang(setting);
  i18n.global.locale.value = lang;
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  return lang;
}