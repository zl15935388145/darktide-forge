import { ref } from 'vue';

export function useFloatingScrollbar() {
  const tbodyEl = ref<HTMLElement | null>(null);
  /**
   * 浮动滚动条走命令式 DOM 操作，不进响应式。
   * 以前每次 scroll 都改一个 ref，会触发整页重渲染；现在只改这根条的 style 和 class。
   */
  const tbodySbEl = ref<HTMLElement | null>(null);
  let sbIdleTimer = 0;
  let sbDragging = false;
  let sbDragStart = { y: 0, top: 0 };
  let sbResizeObserver: ResizeObserver | null = null;

  function tableSbMetrics(): { view: number; total: number; height: number; track: number } | null {
    const el = tbodyEl.value;
    if (!el) return null;
    const view = el.clientHeight;
    const total = el.scrollHeight;
    if (view <= 0 || total <= view + 1) return null;
    const height = Math.max(30, Math.round((view / total) * view));
    return { view, total, height, track: view - height };
  }

  function syncTableSb(): void {
    const el = tbodyEl.value;
    const sb = tbodySbEl.value;
    if (!sb) return;
    const m = tableSbMetrics();
    if (!el || !m) {
      sb.classList.remove('on', 'dragging');
      return;
    }
    const progress = el.scrollTop / (m.total - m.view);
    sb.style.top = `${el.offsetTop + Math.round(progress * m.track)}px`;
    sb.style.height = `${m.height}px`;
  }

  function pokeTableSb(): void {
    syncTableSb();
    const sb = tbodySbEl.value;
    if (!sb || !tableSbMetrics()) return;
    sb.classList.add('on');
    window.clearTimeout(sbIdleTimer);
    sbIdleTimer = window.setTimeout(() => {
      if (!sbDragging) tbodySbEl.value?.classList.remove('on');
    }, 900);
  }

  function startSbDrag(event: PointerEvent): void {
    const el = tbodyEl.value;
    if (!el) return;
    sbDragging = true;
    tbodySbEl.value?.classList.add('on', 'dragging');
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    sbDragStart = { y: event.clientY, top: el.scrollTop };
    event.preventDefault();
  }

  function onSbDrag(event: PointerEvent): void {
    if (!sbDragging) return;
    const el = tbodyEl.value;
    const m = tableSbMetrics();
    if (!el || !m || m.track <= 0) return;
    el.scrollTop = sbDragStart.top + ((event.clientY - sbDragStart.y) / m.track) * (m.total - m.view);
    syncTableSb();
  }

  function endSbDrag(): void {
    if (!sbDragging) return;
    sbDragging = false;
    tbodySbEl.value?.classList.remove('dragging');
    pokeTableSb();
  }

  function attachResizeObserver(): void {
    syncTableSb();
    if (tbodyEl.value && typeof ResizeObserver !== 'undefined') {
      sbResizeObserver?.disconnect();
      sbResizeObserver = new ResizeObserver(() => syncTableSb());
      sbResizeObserver.observe(tbodyEl.value);
    }
  }

  function dispose(): void {
    sbResizeObserver?.disconnect();
    sbResizeObserver = null;
    window.clearTimeout(sbIdleTimer);
  }

  return {
    tbodyEl,
    tbodySbEl,
    syncTableSb,
    pokeTableSb,
    startSbDrag,
    onSbDrag,
    endSbDrag,
    attachResizeObserver,
    dispose,
  };
}
