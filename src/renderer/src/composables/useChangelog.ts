import { computed, ref, type Ref } from 'vue';
import type { UpdateState } from '../types';
import {
  changelogOf,
  changelogSorted,
  compareVersion,
  parseReleaseNotes,
  type ChangeItem,
  type ChangeKind,
  type ChangeVersion,
} from '../data/changelog';

export interface UseChangelogOptions {
  updState: Ref<UpdateState>;
  appVersion: Ref<string>;
  zhUi: Ref<boolean>;
  t: (key: string, params?: Record<string, unknown>) => string;
}

/** 更新日志弹窗与待安装版本说明 */
export function useChangelog(options: UseChangelogOptions) {
  const { updState, appVersion, zhUi, t } = options;

  const changelogOpen = ref(false);
  /** 打开时聚焦的版本号：新版本弹窗传具体版本，关于页传空表示「从头看」 */
  const changelogFocus = ref<string | null>(null);

  function kindLabel(kind: ChangeKind): string {
    if (kind === 'add') return t('changelog.kindAdd');
    if (kind === 'fix') return t('changelog.kindFix');
    return t('changelog.kindTweak');
  }

  function itemText(item: ChangeItem): string {
    return zhUi.value ? item.zh : item.en;
  }

  /** 打包进程序的版本列表：草稿排在最前，同时标出「当前版本」 */
  const changelogList = computed<{ entry: ChangeVersion; isCurrent: boolean }[]>(() =>
    changelogSorted().map((entry) => ({ entry, isCurrent: compareVersion(entry.version, appVersion.value) === 0 })),
  );

  /** 新版本那一版的更新内容：Release 说明 → 随包日志 → 空 */
  const pendingNotes = computed<{ version: string; items: ChangeItem[]; fromRelease: boolean } | null>(() => {
    const s = updState.value;
    if (s.status !== 'available' && s.status !== 'ready') return null;
    const fromRelease = s.status === 'available' ? parseReleaseNotes(s.notes) : [];
    if (fromRelease.length > 0) return { version: s.version, items: fromRelease, fromRelease: true };
    const local = changelogOf(s.version);
    return { version: s.version, items: local?.items ?? [], fromRelease: false };
  });

  /** 关于页那一行的小结：只放前三条，剩下的让用户点进弹窗看 */
  const pendingNotesBrief = computed(() => (pendingNotes.value ? pendingNotes.value.items.slice(0, 3) : []));

  function openChangelog(version?: string): void {
    changelogFocus.value = version ?? null;
    changelogOpen.value = true;
  }

  function closeChangelog(): void {
    changelogOpen.value = false;
    changelogFocus.value = null;
  }

  async function onUpdateDownload(): Promise<void> {
    if (updState.value.status !== 'available') return;
    closeChangelog();
    updState.value = await window.api.downloadUpdate().then((r) => r.state);
  }

  async function onUpdateInstall(): Promise<void> {
    if (updState.value.status !== 'ready') return;
    await window.api.installUpdate();
  }

  const changelogView = computed(() => {
    const focus = changelogFocus.value;
    if (!focus) return changelogList.value;
    const pending = pendingNotes.value;
    if (pending && pending.items.length > 0 && compareVersion(pending.version, focus) === 0) {
      return [
        {
          entry: { version: pending.version, date: changelogOf(pending.version)?.date ?? '', items: pending.items } as ChangeVersion,
          isCurrent: false,
        },
      ];
    }
    const hit = changelogList.value.filter((v) => compareVersion(v.entry.version, focus) === 0);
    return hit.length > 0 ? hit : changelogList.value;
  });

  return {
    changelogOpen,
    changelogFocus,
    kindLabel,
    itemText,
    changelogList,
    pendingNotes,
    pendingNotesBrief,
    openChangelog,
    closeChangelog,
    onUpdateDownload,
    onUpdateInstall,
    changelogView,
  };
}
