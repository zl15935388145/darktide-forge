import { computed, ref, type Ref } from 'vue';
import type { InstalledMod } from '../types';

export interface DiskInfo {
  drive: string;
  total: number;
  free: number;
}

export function useDiskUsage(ownedMods: Ref<InstalledMod[]>, trashBytes: Ref<number>) {
  const diskInfo = ref<DiskInfo | null>(null);

  async function loadDiskInfo(): Promise<void> {
    const result = await window.api.diskUsage();
    diskInfo.value = result.ok
      ? { drive: result.drive ?? '', total: result.total ?? 0, free: result.free ?? 0 }
      : null;
  }

  /** 磁盘条的四段：模组、回收站、其他已用、空闲。总量拿不到时整块不渲染 */
  const diskSegments = computed(() => {
    const d = diskInfo.value;
    if (!d || d.total <= 0) return null;
    const modsBytes = ownedMods.value.reduce((sum, m) => sum + (m.bytes ?? 0), 0);
    const trash = trashBytes.value;
    const used = d.total - d.free;
    return {
      total: d.total,
      free: d.free,
      mods: modsBytes,
      trash,
      other: Math.max(0, used - modsBytes - trash),
    };
  });

  function diskPct(value: number, total: number): string {
    if (total <= 0) return '0%';
    return `${Math.min(100, (value / total) * 100).toFixed(2)}%`;
  }

  return {
    diskInfo,
    diskSegments,
    loadDiskInfo,
    diskPct,
  };
}
