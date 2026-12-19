import { ref } from 'vue';
import type { TrashItem } from '../types';
import { fmtBytes, fmtDateTime } from '../utils/format';

export function useTrash(notify: (text: string, type?: 'ok' | 'warn' | 'err' | 'info', ms?: number) => void) {
  const trashItems = ref<TrashItem[]>([]);
  const trashBytes = ref(0);
  const trashDirPath = ref('');
  const trashBusy = ref(false);
  /** 两段确认的状态：null 表示没在确认，'all' 表示全部清空，否则是某个目录名 */
  const trashConfirm = ref<string | null>(null);
  const trashTime = fmtDateTime;

  async function loadTrash(): Promise<void> {
    trashBusy.value = true;
    try {
      const result = await window.api.trashList();
      trashItems.value = result.items ?? [];
      trashBytes.value = result.bytes ?? 0;
      trashDirPath.value = result.dir ?? '';
    } catch {
      // 读不到就当空的：这一块是辅助信息，不该挡住设置页其他功能
      trashItems.value = [];
      trashBytes.value = 0;
    } finally {
      trashBusy.value = false;
    }
  }

  /** 真正执行删除；调用前界面已经让用户确认过一次 */
  async function doClearTrash(name?: string): Promise<void> {
    trashConfirm.value = null;
    trashBusy.value = true;
    try {
      const result = await window.api.trashClear(name);
      if (!result.ok) {
        notify(result.message ?? '清空失败', 'err');
        return;
      }
      notify(`已删除 ${result.removed} 个旧版本目录（${fmtBytes(result.bytes)}）`);
      await loadTrash();
    } finally {
      trashBusy.value = false;
    }
  }

  async function openTrash(): Promise<void> {
    const result = await window.api.trashOpen();
    if (!result.ok) notify(result.message ?? '打不开目录', 'err');
  }

  return {
    trashItems,
    trashBytes,
    trashDirPath,
    trashBusy,
    trashConfirm,
    trashTime,
    loadTrash,
    doClearTrash,
    openTrash,
  };
}
