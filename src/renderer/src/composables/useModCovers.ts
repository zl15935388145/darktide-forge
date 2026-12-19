import { ref, type Ref } from 'vue';
import type { InstalledMod } from '../types';

/** 模组封面图：按 homepage 解析出的 modId 拉取并缓存封面，失败静默跳过 */
export function useModCovers(mods: Ref<InstalledMod[]>) {
  const covers = ref<Record<string, string>>({});
  let coversLoading = false;

  async function loadCovers(): Promise<void> {
    if (coversLoading) return;
    // 换了游戏目录之后，旧目录的封面键要清掉，否则同名文件夹会挂着上一份封面
    const folders = new Set(mods.value.map((mod) => mod.folder));
    const kept = Object.entries(covers.value).filter(([folder]) => folders.has(folder));
    if (kept.length !== Object.keys(covers.value).length) covers.value = Object.fromEntries(kept);
    const items = mods.value
      .filter((mod) => Boolean(mod.homepage))
      .map((mod) => ({ folder: mod.folder, homepage: mod.homepage }));
    if (items.length === 0) return;
    coversLoading = true;
    try {
      const result = await window.api.coversLoad(items);
      if (result.ok && result.covers) covers.value = { ...covers.value, ...result.covers };
    } catch {
      // 封面属于锦上添花，失败了不打扰用户
    } finally {
      coversLoading = false;
    }
  }

  return {
    covers,
    loadCovers,
  };
}
