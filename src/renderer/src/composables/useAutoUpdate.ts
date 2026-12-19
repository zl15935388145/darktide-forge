import { computed, ref } from 'vue';
import type { UpdateState } from '../types';

export interface UseAutoUpdateOptions {
  t: (key: string, params?: Record<string, unknown>) => string;
  notify: (text: string, type?: 'ok' | 'warn' | 'err' | 'info', ms?: number) => void;
  openChangelog: (version: string) => void;
}

/** 自动更新：状态全部来自主进程推送，渲染层不自己推断 */
export function useAutoUpdate(options: UseAutoUpdateOptions) {
  const { t, notify, openChangelog } = options;
  const updState = ref<UpdateState>({ status: 'idle' });
  const appVersion = ref('0.1.0');

  const updateLabel = computed(() => {
    const s = updState.value;
    if (s.status === 'checking') return t('installed.status.updateChecking');
    if (s.status === 'downloading') return t('installed.status.downloading', { percent: s.percent });
    if (s.status === 'available') return t('installed.status.available', { version: s.version });
    if (s.status === 'ready') return t('installed.status.ready', { version: s.version });
    if (s.status === 'latest') return t('installed.status.latest', { version: s.version });
    return `v${appVersion.value}`;
  });

  const updateDot = computed(() => updState.value.status === 'available' || updState.value.status === 'ready');

  /** 按钮文案：返回语言键（downloading 返回已插值文案） */
  const updateBtnLabel = computed(() => {
    const s = updState.value;
    if (s.status === 'checking') return 'settings.rows.updChecking';
    if (s.status === 'downloading') return t('settings.rows.updDownloading', { n: s.percent });
    if (s.status === 'available') return 'settings.rows.updAvailable';
    if (s.status === 'ready') return 'settings.rows.updReady';
    if (s.status === 'latest') return 'settings.rows.updLatest';
    return 'settings.rows.updCheck';
  });

  const updateHint = computed(() => {
    const s = updState.value;
    if (s.status === 'available') return t('settings.rows.updHintAvailable', { v: s.version });
    if (s.status === 'ready') return t('settings.rows.updHintReady');
    if (s.status === 'dev') return t('settings.rows.updHintDev');
    return t('settings.rows.updCheck');
  });

  async function onUpdateClick(): Promise<void> {
    const s = updState.value;
    if (s.status === 'available') {
      // 先让人看清这版改了什么，下载按钮放在更新日志弹窗里
      openChangelog(s.version);
      return;
    }
    if (s.status === 'ready') {
      await window.api.installUpdate();
      return;
    }
    const r = await window.api.checkUpdate();
    updState.value = r.state;
    appVersion.value = r.version;
    if (r.state.status === 'latest') notify(`已经是最新版本 v${r.state.version}`);
    if (r.state.status === 'dev') notify('开发模式不检查更新，打包安装后才会生效');
    if (r.state.status === 'error') notify(r.state.message, 'err');
  }

  return {
    updState,
    appVersion,
    updateLabel,
    updateDot,
    updateBtnLabel,
    updateHint,
    onUpdateClick,
  };
}
