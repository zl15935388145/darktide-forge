import { reactive, ref, watch, type Ref } from 'vue';
import type { InstalledMod, NexusMod, RuleFindings } from '../types';
import { readJsonCache, writeJsonCache } from '../utils/storage';

const SUM_MAX_CHARS = 160;
const SUM_CACHE_KEY = 'forge:sumZh';

/** 是不是一整段英文（含中文的说明已经不用翻了） */
function looksEnglish(text: string): boolean {
  return /[A-Za-z]{3,}/.test(text) && !/[\u3400-\u9fff]/.test(text);
}

/** 有些 N 网简介缓存把中文拼在英文后面，卡片只显示两行时只保留中文段 */
function preferChineseTail(text: string): string {
  const firstCjk = text.search(/[\u3400-\u9fff]/);
  if (firstCjk < 80) return text;
  const tail = text.slice(firstCjk);
  return tail.length >= 20 ? tail : text;
}

export interface UseSummaryTranslationOptions {
  zhUi: Ref<boolean>;
  translateReady: Ref<boolean>;
  browseList: Ref<NexusMod[]>;
  mods: Ref<InstalledMod[]>;
  rules: Ref<RuleFindings | null>;
  isNamePumping: () => boolean;
  t: (key: string) => string;
}

export function useSummaryTranslation(options: UseSummaryTranslationOptions) {
  const { zhUi, translateReady, browseList, mods, rules, isNamePumping, t } = options;

  const sumZh = ref<Record<string, string>>(readJsonCache(SUM_CACHE_KEY));
  let sumCacheTimer: ReturnType<typeof setTimeout> | undefined;

  watch(
    sumZh,
    () => {
      if (sumCacheTimer) clearTimeout(sumCacheTimer);
      sumCacheTimer = setTimeout(() => writeJsonCache(SUM_CACHE_KEY, sumZh.value, 300), 1200);
    },
    { flush: 'post' },
  );

  const sumQueue: string[] = [];
  const sumQueued = new Set<string>();
  const sumFailed = reactive(new Set<string>());
  let sumPumping = false;

  function sumZhOf(summary: string | null | undefined): string {
    const text = (summary ?? '').trim();
    if (!text) return '';
    if (!zhUi.value) return text;
    if (!translateReady.value) return text;
    const zh = sumZh.value[text];
    if (zh) return zh;
    if (!looksEnglish(text)) return preferChineseTail(text);
    if (sumFailed.has(text)) return text;
    return t('installed.translating');
  }

  async function pumpSummaries(): Promise<void> {
    if (sumPumping) return;
    sumPumping = true;
    const batch: Record<string, string> = {};
    try {
      while (sumQueue.length > 0) {
        if (!zhUi.value) {
          sumQueue.length = 0;
          break;
        }
        if (isNamePumping()) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          continue;
        }
        const text = sumQueue.shift() as string;
        try {
          const result = await window.api.translateText(text.slice(0, SUM_MAX_CHARS));
          const zh = result.ok ? (result.translation ?? '').trim() : '';
          if (zh && /[\u3400-\u9fff]/.test(zh)) batch[text] = zh;
          else sumFailed.add(text);
        } catch {
          sumFailed.add(text);
        }
        await new Promise((resolve) => setTimeout(resolve, 30));
      }
    } finally {
      sumPumping = false;
      sumQueued.clear();
      if (Object.keys(batch).length > 0) sumZh.value = { ...sumZh.value, ...batch };
    }
  }

  function enqueueSummaries(): void {
    if (!zhUi.value || !translateReady.value) return;
    const enqueue = (raw: string | null | undefined): void => {
      const text = (raw ?? '').trim();
      if (!text || !looksEnglish(text)) return;
      if (sumZh.value[text] !== undefined || sumQueued.has(text) || sumFailed.has(text)) return;
      sumQueued.add(text);
      sumQueue.push(text);
    };
    for (const mod of browseList.value) enqueue(mod.summary);
    const byFolder = new Map(mods.value.map((mod) => [mod.folder.toLowerCase(), mod]));
    for (const pair of rules.value?.conflicts ?? []) {
      for (const folder of [pair.a, pair.b]) {
        const mod = byFolder.get(folder.toLowerCase());
        if (mod?.description) enqueue(mod.description.replace(/\s+/g, ' '));
      }
    }
    void pumpSummaries();
  }

  function clearSummaryCache(): void {
    if (sumCacheTimer) {
      clearTimeout(sumCacheTimer);
      sumCacheTimer = undefined;
    }
    sumQueue.length = 0;
    sumQueued.clear();
    sumFailed.clear();
    sumZh.value = {};
  }

  function dispose(): void {
    if (sumCacheTimer) {
      clearTimeout(sumCacheTimer);
      sumCacheTimer = undefined;
    }
  }

  return {
    sumZhOf,
    enqueueSummaries,
    clearSummaryCache,
    dispose,
  };
}
