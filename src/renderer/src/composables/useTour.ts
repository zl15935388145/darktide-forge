import { computed, nextTick, ref, type Ref } from 'vue';
import type { Settings } from '../types';

export interface TourStep<V extends string = string, T extends string = string> {
  key: string;
  title: string;
  /** 文案里带 <b>，内容全部是常量键，不接任何外部输入 */
  html: string;
  /** 进入这一步前先切到哪个页面 */
  view?: V;
  tab?: T;
  /** 需要高亮的元素；找不到（比如还没装模组）就不高亮，卡片居中 */
  target?: string;
}

export const TOUR_DEMO_ROWS = [
  { folder: 'dml', name: 'Darktide Mod Loader', version: '26.06.24', latest: null as string | null, author: 'Darktide Modders', bytes: 1_350_000, order: 1 },
  { folder: 'dmf', name: 'Darktide Mod Framework', version: '26.10.22', latest: '26.11.03', author: 'Darktide Modders', bytes: 28_600_000, order: 2 },
];

export const TOUR_DEMO_ORDER = [
  { folder: 'dml', name: 'Darktide Mod Loader' },
  { folder: 'dmf', name: 'Darktide Mod Framework' },
];

export interface UseTourOptions<V extends string, T extends string> {
  steps: TourStep<V, T>[];
  view: Ref<V>;
  setTab: Ref<T>;
  settings: Ref<Settings | null>;
  viewMode: Ref<'list' | 'card'>;
  filteredCount: Ref<number>;
  orderModCount: Ref<number>;
}

export function useTour<V extends string, T extends string>(options: UseTourOptions<V, T>) {
  const { steps, view, setTab, settings, viewMode, filteredCount, orderModCount } = options;

  const tourOpen = ref(false);
  const tourIndex = ref(0);
  const tourRect = ref<{ x: number; y: number; w: number; h: number } | null>(null);
  const tourFallback = ref(false);
  let tourReturnView: V | null = null;
  let tourToken = 0;

  const tourStep = computed<TourStep<V, T> | null>(() => steps[tourIndex.value] ?? null);
  const tourIsLast = computed(() => tourIndex.value >= steps.length - 1);
  const tourDemoRows = computed(() => tourOpen.value && viewMode.value === 'list' && filteredCount.value === 0);
  const tourDemoOrder = computed(() => tourOpen.value && orderModCount.value === 0);

  function placeTour(selector: string): boolean {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) return false;
    const before = el.getBoundingClientRect();
    if (before.width === 0 && before.height === 0) return false;
    const visible = before.top >= 8 && before.bottom <= window.innerHeight - 8;
    if (!visible) {
      el.scrollIntoView({ block: 'center', inline: 'nearest' });
      const after = el.getBoundingClientRect();
      if (after.width === 0 && after.height === 0) return false;
      tourRect.value = { x: after.left, y: after.top, w: after.width, h: after.height };
      return true;
    }
    tourRect.value = { x: before.left, y: before.top, w: before.width, h: before.height };
    return true;
  }

  async function measureTour(): Promise<void> {
    const token = ++tourToken;
    tourRect.value = null;
    tourFallback.value = false;
    const step = tourStep.value;
    if (!step?.target) return;
    await nextTick();
    if (token !== tourToken) return;
    if (placeTour(step.target)) return;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? 140 : 260));
      if (token !== tourToken) return;
      if (placeTour(step.target)) return;
    }
    if (token === tourToken) tourFallback.value = true;
  }

  async function goTourStep(next: number): Promise<void> {
    const index = Math.max(0, Math.min(steps.length - 1, next));
    tourIndex.value = index;
    const step = steps[index];
    if (step?.view && view.value !== step.view) view.value = step.view;
    if (step?.tab) setTab.value = step.tab;
    await measureTour();
  }

  async function startTour(): Promise<void> {
    if (tourOpen.value) return;
    tourReturnView = view.value;
    tourOpen.value = true;
    await goTourStep(0);
  }

  async function endTour(): Promise<void> {
    if (!tourOpen.value) return;
    tourOpen.value = false;
    tourRect.value = null;
    tourFallback.value = false;
    tourToken += 1;
    if (tourReturnView) view.value = tourReturnView;
    tourReturnView = null;
    if (settings.value?.onboarded) return;
    const result = await window.api.setPrefs({ onboarded: true }).catch(() => null);
    if (result?.ok && result.settings) settings.value = result.settings;
  }

  async function tourNext(): Promise<void> {
    if (tourIsLast.value) await endTour();
    else await goTourStep(tourIndex.value + 1);
  }

  async function tourPrev(): Promise<void> {
    if (tourIndex.value <= 0) return;
    await goTourStep(tourIndex.value - 1);
  }

  function onTourResize(): void {
    if (tourOpen.value) void measureTour();
  }

  function onTourKey(event: KeyboardEvent): void {
    if (!tourOpen.value) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      void endTour();
    } else if (event.key === 'ArrowRight' || event.key === 'Enter') {
      event.preventDefault();
      void tourNext();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      void tourPrev();
    }
  }

  const tourHoleStyle = computed(() => {
    const r = tourRect.value;
    if (!r) return {};
    const pad = 6;
    return {
      left: `${Math.max(0, r.x - pad)}px`,
      top: `${Math.max(0, r.y - pad)}px`,
      width: `${r.w + pad * 2}px`,
      height: `${r.h + pad * 2}px`,
    };
  });

  const tourCardStyle = computed(() => {
    const r = tourRect.value;
    if (!r) return {};
    const CARD_W = 360;
    const CARD_H = 220;
    const MARGIN = 16;
    const GAP = 16;
    const tall = r.h > window.innerHeight * 0.5;
    const roomRight = window.innerWidth - (r.x + r.w) - GAP - MARGIN;
    if (tall && roomRight >= CARD_W) {
      const centered = r.y + r.h / 2 - CARD_H / 2;
      const top = Math.min(Math.max(MARGIN, centered), window.innerHeight - CARD_H - MARGIN);
      return { left: `${r.x + r.w + GAP}px`, top: `${top}px`, width: `${CARD_W}px` };
    }
    const maxLeft = Math.max(MARGIN, window.innerWidth - CARD_W - MARGIN);
    const left = Math.min(Math.max(MARGIN, r.x + r.w / 2 - CARD_W / 2), maxLeft);
    const below = r.y + r.h + GAP;
    const top = below + CARD_H > window.innerHeight - MARGIN ? Math.max(MARGIN, r.y - GAP - CARD_H) : below;
    return { left: `${left}px`, top: `${top}px`, width: `${CARD_W}px` };
  });

  function mount(): void {
    window.addEventListener('keydown', onTourKey);
    window.addEventListener('resize', onTourResize);
  }

  function unmount(): void {
    window.removeEventListener('keydown', onTourKey);
    window.removeEventListener('resize', onTourResize);
  }

  return {
    tourOpen,
    tourIndex,
    tourRect,
    tourFallback,
    tourStep,
    tourIsLast,
    tourDemoRows,
    tourDemoOrder,
    tourHoleStyle,
    tourCardStyle,
    startTour,
    endTour,
    tourNext,
    tourPrev,
    mount,
    unmount,
  };
}
