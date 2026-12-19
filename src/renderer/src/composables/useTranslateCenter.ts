import { computed, ref, type Ref } from 'vue';

export const TRIAL_SAMPLE = 'This mod restores the original reload speed of the Bolter.';

export interface UseTranslateCenterOptions {
  t: (key: string) => string;
  notify: (text: string, type?: 'ok' | 'warn' | 'err' | 'info', ms?: number) => void;
  setViewTranslate: () => void;
  loadTranslation: () => Promise<void>;
}

/** 翻译中心：试译框与译文缓存统计/清理 */
export function useTranslateCenter(options: UseTranslateCenterOptions) {
  const { t, notify, setViewTranslate, loadTranslation } = options;

  const trialText = ref(TRIAL_SAMPLE);
  const trialOut = ref('');
  const trialErr = ref('');
  const trialBusy = ref(false);
  const trialMs = ref(0);
  const cacheStats = ref<{ count: number; bytes: number } | null>(null);
  const cacheBusy = ref(false);
  const cacheConfirmClear = ref(false);

  const cacheSizeText = computed(() => {
    if (!cacheStats.value) return '—';
    const kb = cacheStats.value.bytes / 1024;
    return kb < 1 ? `${cacheStats.value.bytes} B` : `${kb.toFixed(1)} KB`;
  });

  async function refreshCacheStats(): Promise<void> {
    const result = await window.api.translateCacheStats();
    if (result.ok) cacheStats.value = { count: result.count, bytes: result.bytes };
  }

  function openTranslate(): void {
    setViewTranslate();
    void refreshCacheStats();
    void loadTranslation();
  }

  async function runTrial(): Promise<void> {
    const text = trialText.value.trim();
    if (!text || trialBusy.value) return;
    trialBusy.value = true;
    trialErr.value = '';
    trialOut.value = '';
    const started = performance.now();
    try {
      const result = await window.api.translateText(text);
      trialMs.value = Math.round(performance.now() - started);
      if (!result.ok) {
        trialErr.value = result.message ?? t('installed.errTranslate');
        return;
      }
      trialOut.value = result.translation ?? '';
      void refreshCacheStats();
    } finally {
      trialBusy.value = false;
    }
  }

  async function clearTranslateCache(): Promise<void> {
    if (cacheBusy.value) return;
    cacheBusy.value = true;
    try {
      const result = await window.api.translateClearCache();
      cacheConfirmClear.value = false;
      if (!result.ok) {
        notify('清空缓存失败', 'err');
        return;
      }
      notify(`已清空 ${result.cleared} 条译文缓存`);
      await refreshCacheStats();
    } finally {
      cacheBusy.value = false;
    }
  }

  return {
    trialText,
    trialOut,
    trialErr,
    trialBusy,
    trialMs,
    cacheStats,
    cacheBusy,
    cacheConfirmClear,
    cacheSizeText,
    refreshCacheStats,
    openTranslate,
    runTrial,
    clearTranslateCache,
  };
}
