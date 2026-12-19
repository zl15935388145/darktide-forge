import { computed, ref, type Ref } from 'vue';
import type { InstalledMod } from '../types';

export interface UseBulkSelectionOptions {
  filtered: Ref<InstalledMod[]>;
  selected: Ref<string | null>;
  locale: Ref<string>;
  notify: (text: string, type?: 'ok' | 'warn' | 'err' | 'info', ms?: number) => void;
  refresh: () => Promise<void>;
}

/** 已安装页多选与批量启停/卸载（与 Windows 资源管理器一致的单击 / Ctrl / Shift 交互） */
export function useBulkSelection(options: UseBulkSelectionOptions) {
  const { filtered, selected, locale, notify, refresh } = options;

  const picked = ref<string[]>([]);
  const bulkBusy = ref(false);
  /**
   * 行级操作的互斥锁：单个启停、↑↓ 挪位、依赖修复、卸载都读同一份磁盘顺序，
   * 并发会按旧数据算位置。一次只让一个进来。
   */
  const rowBusy = ref(false);
  /** 只有登记在 mod_load_order.txt 里的模组才能启停 */
  const pickable = computed(() => filtered.value.filter((m) => m.orderIndex !== null).map((m) => m.folder));
  /** 勾了但被筛选条件藏起来的项不算数 */
  const pickedValid = computed(() => picked.value.filter((folder) => pickable.value.includes(folder)));
  const allPicked = computed(() => pickable.value.length > 0 && pickable.value.every((f) => picked.value.includes(f)));
  const somePicked = computed(() => pickedValid.value.length > 0 && !allPicked.value);
  const pickAnchor = ref<string | null>(null);

  function togglePick(folder: string): void {
    pickAnchor.value = folder;
    picked.value = picked.value.includes(folder)
      ? picked.value.filter((f) => f !== folder)
      : [...picked.value, folder];
  }

  function onRowClick(mod: InstalledMod, ev: MouseEvent): void {
    selected.value = mod.folder;
    const idx = filtered.value.findIndex((m) => m.folder === mod.folder);
    const anchorIdx = pickAnchor.value ? filtered.value.findIndex((m) => m.folder === pickAnchor.value) : -1;
    if (ev.shiftKey && anchorIdx >= 0 && idx >= 0) {
      const from = Math.min(anchorIdx, idx);
      const to = Math.max(anchorIdx, idx);
      picked.value = filtered.value
        .slice(from, to + 1)
        .map((m) => m.folder)
        .filter((f) => pickable.value.includes(f));
      return;
    }
    if (ev.ctrlKey || ev.metaKey) {
      if (!pickable.value.includes(mod.folder)) return;
      const next = picked.value.includes(mod.folder)
        ? picked.value.filter((f) => f !== mod.folder)
        : [...picked.value, mod.folder];
      const anchor = pickAnchor.value;
      if (anchor && anchor !== mod.folder && pickable.value.includes(anchor) && !next.includes(anchor)) {
        next.push(anchor);
      }
      picked.value = next;
      pickAnchor.value = mod.folder;
      return;
    }
    picked.value = [];
    pickAnchor.value = mod.folder;
  }

  function togglePickAll(): void {
    picked.value = allPicked.value ? [] : [...pickable.value];
  }

  function clearPick(): void {
    picked.value = [];
  }

  async function bulkToggle(enabled: boolean): Promise<void> {
    const names = pickedValid.value;
    if (names.length === 0) return;
    bulkBusy.value = true;
    try {
      const result = await window.api.setManyEnabled(names, enabled);
      if (!result.ok) {
        notify(result.message ?? '批量操作失败', 'err');
        return;
      }
      const changed = result.changedNames?.length ?? 0;
      const missing = result.missing?.length ?? 0;
      let message = enabled ? `已启用 ${changed} 个模组（顺序文件已备份）` : `已禁用 ${changed} 个模组（顺序文件已备份）`;
      if (missing > 0) message += `，${missing} 个不在加载顺序里没动`;
      notify(message);
      clearPick();
      await refresh();
    } finally {
      bulkBusy.value = false;
    }
  }

  async function bulkUninstall(): Promise<void> {
    const names = pickedValid.value;
    if (names.length === 0 || bulkBusy.value) return;
    bulkBusy.value = true;
    try {
      const result = await window.api.uninstallMany(names);
      if (!result.ok) {
        if (result.message !== '已取消') notify(result.message ?? '批量卸载失败', 'err');
        return;
      }
      const failed = result.failed ?? [];
      let message = `已卸载 ${result.removed ?? 0} 个，文件夹都在回收站`;
      if (failed.length > 0) {
        const head = failed.slice(0, 3).map((f) => f.folder).join(locale.value === 'zh' ? '、' : ', ');
        message += `；${failed.length} 个没卸掉：${head}${failed.length > 3 ? '…' : ''}`;
      }
      notify(message, failed.length > 0 ? 'err' : 'ok', 6000);
      if (selected.value && names.includes(selected.value)) selected.value = null;
      clearPick();
      await refresh();
    } finally {
      bulkBusy.value = false;
    }
  }

  return {
    picked,
    bulkBusy,
    rowBusy,
    pickable,
    pickedValid,
    allPicked,
    somePicked,
    pickAnchor,
    togglePick,
    onRowClick,
    togglePickAll,
    clearPick,
    bulkToggle,
    bulkUninstall,
  };
}
