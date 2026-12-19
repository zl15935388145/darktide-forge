import { computed, ref, type Ref } from 'vue';
import type { InstalledMod } from '../types';
import type { ExportModRow } from '../../../core/export.ts';
import { formatMb } from '../../../core/offlineTranslate.ts';

export type ExportScope = 'all' | 'enabled' | 'picked';

/** 导出入口的开关（逻辑和弹窗留在原地，改成 true 就会重新出现） */
export const EXPORT_ENABLED = false;

const EXPORT_TABLE_COLUMNS = [
  'colName',
  'colFolder',
  'colVersion',
  'colAuthor',
  'colState',
  'colOrder',
  'colSize',
  'colTags',
  'colModId',
  'colUrl',
  'colRequires',
  'colAfter',
] as const;

export interface UseExportOptions {
  ownedMods: Ref<InstalledMod[]>;
  pickedValid: Ref<string[]>;
  modLinks: Ref<Record<string, { url: string; modId: number }>>;
  effectiveModId: (mod: InstalledMod) => number | null;
  tagsOf: (folder: string) => string[];
  t: (key: string, params?: Record<string, unknown>) => string;
  notify: (text: string, type?: 'ok' | 'warn' | 'err' | 'info', ms?: number) => void;
}

export function useExport(options: UseExportOptions) {
  const { ownedMods, pickedValid, modLinks, effectiveModId, tagsOf, t, notify } = options;

  const exportPackOpen = ref(false);
  const exportTableOpen = ref(false);
  const exportPackScope = ref<ExportScope>('all');
  const exportTableScope = ref<ExportScope>('all');
  /** 整合包是否把模组文件本体打进去。关掉就只带清单与加载顺序 */
  const exportPackFiles = ref(true);
  const exportBusy = ref(false);

  function exportModsOf(scope: ExportScope): InstalledMod[] {
    if (scope === 'enabled') return ownedMods.value.filter((mod) => mod.enabled);
    if (scope === 'picked') return ownedMods.value.filter((mod) => pickedValid.value.includes(mod.folder));
    return ownedMods.value;
  }

  function exportRowsOf(scope: ExportScope): ExportModRow[] {
    return exportModsOf(scope).map((mod) => {
      const linked = modLinks.value[mod.folder];
      const modId = effectiveModId(mod);
      return {
        folder: mod.folder,
        name: mod.name,
        version: mod.version,
        author: mod.author,
        enabled: mod.enabled,
        orderIndex: mod.orderIndex,
        bytes: mod.bytes,
        requires: [...mod.requires],
        loadAfter: [...mod.loadAfter],
        nexus: modId === null ? null : { modId, url: linked?.url ?? mod.homepage ?? '' },
        tags: [...tagsOf(mod.folder)],
      };
    });
  }

  function exportBytesOf(scope: ExportScope): number {
    return exportModsOf(scope).reduce((sum, mod) => sum + (Number.isFinite(mod.bytes) ? mod.bytes : 0), 0);
  }

  function exportSizeText(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return formatMb(bytes);
  }

  function exportScopeLabel(scope: ExportScope): string {
    const n = exportModsOf(scope).length;
    if (scope === 'enabled') return t('installed.exportScope.enabled', { n });
    if (scope === 'picked') return t('installed.exportScope.picked', { n });
    return t('installed.exportScope.all', { n });
  }

  const EXPORT_MENU = computed(() => [
    { label: t('installed.exportPack'), key: 'pack' },
    { label: t('installed.exportTable'), key: 'table' },
  ]);

  function openExportDialog(kind: 'pack' | 'table'): void {
    const scope: ExportScope = pickedValid.value.length > 0 ? 'picked' : 'all';
    if (exportModsOf(scope).length === 0) {
      notify(t('installed.exportEmpty'), 'err');
      return;
    }
    if (kind === 'pack') {
      exportPackScope.value = scope;
      exportPackOpen.value = true;
    } else {
      exportTableScope.value = scope;
      exportTableOpen.value = true;
    }
  }

  async function runExportPack(): Promise<void> {
    if (exportBusy.value) return;
    const rows = exportRowsOf(exportPackScope.value);
    if (rows.length === 0) {
      notify(t('installed.exportEmpty'), 'err');
      return;
    }
    exportBusy.value = true;
    try {
      const result = await window.api.exportModPack({
        folders: rows.map((row) => row.folder),
        includeFiles: exportPackFiles.value,
        rows,
      });
      if (result.canceled) return;
      if (!result.ok) {
        notify(result.message ?? '导出失败', 'err');
        return;
      }
      exportPackOpen.value = false;
      notify(
        t('installed.exportPackDone', {
          name: result.name,
          n: result.modCount ?? rows.length,
          size: formatMb(result.bytes ?? 0),
        }),
        'ok',
        6000,
      );
    } catch (err) {
      notify((err as Error).message, 'err');
    } finally {
      exportBusy.value = false;
    }
  }

  function exportTableHeaders(): string[] {
    return EXPORT_TABLE_COLUMNS.map((key) => t(`installed.exportTableCols.${key}`));
  }

  function exportTableRows(scope: ExportScope): Array<Array<string | number | null>> {
    return exportRowsOf(scope).map((row) => [
      row.name,
      row.folder,
      row.version ?? '',
      row.author ?? '',
      row.enabled ? t('installed.exportTableCols.stateOn') : t('installed.exportTableCols.stateOff'),
      row.orderIndex ?? '',
      Number((row.bytes / 1024 / 1024).toFixed(1)),
      row.tags.join(' / '),
      row.nexus?.modId ?? '',
      row.nexus?.url ?? '',
      row.requires.join(' / '),
      row.loadAfter.join(' / '),
    ]);
  }

  async function runExportTable(): Promise<void> {
    if (exportBusy.value) return;
    const rows = exportTableRows(exportTableScope.value);
    if (rows.length === 0) {
      notify(t('installed.exportEmpty'), 'err');
      return;
    }
    exportBusy.value = true;
    try {
      const result = await window.api.exportModTable({ headers: exportTableHeaders(), rows });
      if (result.canceled) return;
      if (!result.ok) {
        notify(result.message ?? '导出失败', 'err');
        return;
      }
      exportTableOpen.value = false;
      notify(t('installed.exportTableDone', { name: result.name, n: result.rows ?? rows.length }), 'ok', 5000);
    } catch (err) {
      notify((err as Error).message, 'err');
    } finally {
      exportBusy.value = false;
    }
  }

  return {
    exportPackOpen,
    exportTableOpen,
    exportPackScope,
    exportTableScope,
    exportPackFiles,
    exportBusy,
    exportModsOf,
    exportBytesOf,
    exportSizeText,
    exportScopeLabel,
    EXPORT_MENU,
    openExportDialog,
    runExportPack,
    exportTableHeaders,
    runExportTable,
  };
}
