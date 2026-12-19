import { computed, ref, watch, type Ref } from 'vue';
import type { Settings } from '../types';
import type { IconName } from '../components/icons';
import { applyLang, type LangSetting } from '../i18n';
import { safeStorageSet } from '../utils/storage';

export type SetTabKey = 'general' | 'appearance' | 'mods' | 'account' | 'keys' | 'storage' | 'about';

export const SET_TABS: { key: SetTabKey; name: string; icon: IconName; kw: string }[] = [
  { key: 'general', name: 'settings.tabs.general', icon: 'settings', kw: '启动 恢复 上次 页面 窗口 托盘 关闭 开机 自启 后台 通知 位置 测试 提醒 弹出 角落 语言 language' },
  { key: 'appearance', name: 'settings.tabs.appearance', icon: 'palette', kw: '主题 配色 色调 壁纸 背景 可见度 不透明度 缩放 界面 字号 皮肤 纯色 图片 大小' },
  { key: 'mods', name: 'settings.tabs.mods', icon: 'puzzle', kw: '模组 游戏 目录 路径 mods 自动 安装 启用 更新 检查 配额 关联 n网 补全 链接 覆盖 回收站 搜索' },
  { key: 'account', name: 'settings.tabs.account', icon: 'globe', kw: 'nexus 账号 key 密钥 配额 中文名 数据库 翻译 缓存 有道 离线 会员 引擎 资料库 导入 移除 每小时 每天' },
  { key: 'keys', name: 'settings.tabs.keys', icon: 'keyboard', kw: '快捷键 键盘 ctrl shift 空格 删除 f5 esc home end 翻页 搜索 多选 上下 全选 设置' },
  { key: 'storage', name: 'settings.tabs.storage', icon: 'trash', kw: '回收站 磁盘 空间 占用 容量 旧版本 清理 大小 剩余 删除 恢复 缓存 日志 清除 cache' },
  { key: 'about', name: 'settings.tabs.about', icon: 'file', kw: '关于 版本 更新 electron chromium node 系统 数据目录 日志 环境 许可 声明 商标 第三方 版权' },
];

export const LANG_OPTIONS: { key: LangSetting; label: string }[] = [
  { key: 'auto', label: 'settings.language.auto' },
  { key: 'zh', label: 'settings.language.zh' },
  { key: 'en', label: 'settings.language.en' },
];

export const TOAST_POS = [
  { key: 'tl', name: 'toast.tl' },
  { key: 'tr', name: 'toast.tr' },
  { key: 'bl', name: 'toast.bl' },
  { key: 'br', name: 'toast.br' },
] as const;

export const VIEW_KEYS = ['installed', 'order', 'browse', 'diag', 'translate', 'settings'] as const;

export interface UseSettingsNavOptions {
  settings: Ref<Settings | null>;
  view: Ref<string>;
  t: (key: string, params?: Record<string, unknown>) => string;
  notify: (text: string, type?: 'ok' | 'warn' | 'err' | 'info', ms?: number) => void;
}

export function useSettingsNav(options: UseSettingsNavOptions) {
  const { settings, view, t, notify } = options;

  const setTab = ref<SetTabKey>('general');
  const setQuery = ref('');

  function pickTab(key: SetTabKey): void {
    setTab.value = key;
  }

  function setHit(kw: string): boolean {
    const q = setQuery.value.trim().toLowerCase();
    if (!q) return true;
    const hay = kw.toLowerCase();
    return q.split(/\s+/).every((w) => hay.includes(w));
  }

  const setOtherHits = computed(() => {
    const q = setQuery.value.trim().toLowerCase();
    if (!q) return [];
    const words = q.split(/\s+/);
    return SET_TABS.filter((tab) => tab.key !== setTab.value && words.every((w) => tab.kw.includes(w))).map((tab) => ({
      key: tab.key,
      name: tab.name,
      icon: tab.icon,
    }));
  });

  watch(setQuery, (q) => {
    if (!q.trim()) return;
    const cur = SET_TABS.find((tab) => tab.key === setTab.value);
    if (cur && setHit(cur.kw)) return;
    const next = SET_TABS.find((tab) => setHit(tab.kw));
    if (next && next.key !== setTab.value) setTab.value = next.key;
  });

  const currentToastPos = computed<Settings['toastPos']>(() => settings.value?.toastPos ?? 'br');

  async function setToastPos(pos: Settings['toastPos']): Promise<void> {
    const result = await window.api.setPrefs({ toastPos: pos });
    if (!result.ok || !result.settings) {
      notify(t('settings.saveFailed'), 'err');
      return;
    }
    settings.value = result.settings;
    const label = t(TOAST_POS.find((p) => p.key === pos)?.name ?? 'toast.br');
    notify(t('settings.toastChanged', { name: label }), 'ok');
  }

  async function setRestoreLastView(on: boolean): Promise<void> {
    const result = await window.api.setPrefs({ restoreLastView: on });
    if (!result.ok || !result.settings) {
      notify('保存设置失败', 'err');
      return;
    }
    settings.value = result.settings;
    notify(on ? '已开启：下次启动回到这次停留的页面' : '已关闭：每次启动都从「已安装」进入');
  }

  const currentLanguage = computed<LangSetting>(() => settings.value?.language ?? 'auto');

  async function setLanguage(lang: LangSetting): Promise<void> {
    const result = await window.api.setPrefs({ language: lang });
    if (!result.ok || !result.settings) {
      notify(t('settings.language.name') + '：' + t('common.save'), 'err');
      return;
    }
    settings.value = result.settings;
    applyLang(lang);
  }

  watch(view, (next) => {
    safeStorageSet('dtf.lastView', next);
  });

  return {
    setTab,
    setQuery,
    pickTab,
    setHit,
    setOtherHits,
    currentToastPos,
    setToastPos,
    setRestoreLastView,
    currentLanguage,
    setLanguage,
  };
}
