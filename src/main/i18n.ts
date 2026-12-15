/**
 * 主进程侧的界面语言。
 *
 * 渲染层的文案走 vue-i18n，但有三类文字是主进程自己交给操作系统画的，
 * 渲染层管不到：托盘右键菜单、系统原生确认框（卸载模组）、以及
 * 通过 IPC 推给界面的进度短语（「准备问 N 网」）。
 *
 * 这里不搞 key 表：只有几十处，`tm('中文', 'English')` 两个参数摆在一起
 * 反而最好改也最好审 —— 谁都能一眼看出哪句缺翻译。
 */

import { app } from 'electron';

type Lang = 'zh' | 'en';

let current: Lang = 'zh';

/** 把设置里的语言值（可能还是 'auto'）解析成实际语言 */
export function resolveLang(setting: string | undefined): Lang {
  if (setting === 'zh') return 'zh';
  if (setting === 'en') return 'en';
  // auto：跟系统。getLocale 返回 zh-CN / en-US 这种
  const sys = String(app.getLocale?.() ?? '').toLowerCase();
  return sys.startsWith('zh') ? 'zh' : 'en';
}

/** 设置变更或启动读取设置之后调用一次；之后 tm() 立即跟着变 */
export function setMainLang(setting: string | undefined): void {
  current = resolveLang(setting);
}

export function mainLang(): Lang {
  return current;
}

/** 主进程里的双语字符串：language=en 取英文，其余取中文 */
export function tm(zh: string, en: string): string {
  return current === 'en' ? en : zh;
}