export function safeStorageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeStorageSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 隐私模式或配额满时忽略写入失败，不影响主流程
  }
}

export function readJsonCache(key: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string') out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export function writeJsonCache(key: string, value: Record<string, string>, keep = 400): void {
  try {
    let entries = Object.entries(value);
    if (entries.length > keep) entries = entries.slice(entries.length - keep);
    localStorage.setItem(key, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // 配额满或隐私模式：写不进去只是下次要重翻，功能不受影响
  }
}
