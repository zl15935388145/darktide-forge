import { computed, ref, type Ref } from 'vue';
import { tToast } from '../i18n/toast';

export interface ToastItem {
  id: number;
  text: string;
  /* ok 成功 / warn 需要留意 / err 失败 / info 中性说明（四个色调各自有图标） */
  type: 'ok' | 'warn' | 'err' | 'info';
  /** 这条一共活多久（毫秒）：进度条时长和自动消失都按它算 */
  life: number;
}

export interface NoticeItem {
  id: number;
  text: string;
  type: ToastItem['type'];
  /** 弹出的时刻（毫秒时间戳），面板里按它排序和显示时间 */
  at: number;
  read: boolean;
}

export function noticeTime(at: number): string {
  const d = new Date(at);
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/**
 * 通知里的关键字高亮：调用方用 **关键字** 标出来，这里切成小段渲染。
 * 不用 v-html：模组名、目录名都是外部数据，拼 HTML 既不安全也没必要。
 */
export function toastParts(text: string): { text: string; hit: boolean }[] {
  const out: { text: string; hit: boolean }[] = [];
  const re = /\*\*(.+?)\*\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), hit: false });
    out.push({ text: m[1], hit: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), hit: false });
  return out.length > 0 ? out : [{ text, hit: false }];
}

export function useToasts(locale: Ref<string>) {
  const toasts = ref<ToastItem[]>([]);
  let toastSeq = 0;
  /**
   * 计时器单独放，不塞进响应式对象：
   * 悬停/移开会反复改它，塞进去等于每次鼠标划过都触发一轮无关重渲染。
   */
  const toastTimers = new Map<number, { timer: number; left: number; at: number }>();

  function armToast(id: number, ms: number): void {
    toastTimers.set(id, { timer: window.setTimeout(() => dropToast(id), ms), left: ms, at: performance.now() });
  }

  function dropToast(id: number): void {
    const rec = toastTimers.get(id);
    if (rec) {
      window.clearTimeout(rec.timer);
      toastTimers.delete(id);
    }
    toasts.value = toasts.value.filter((t) => t.id !== id);
  }

  /* 鼠标停在某条通知上：连计时带进度条一起冻住 */
  function pauseToast(id: number): void {
    const rec = toastTimers.get(id);
    if (!rec) return;
    window.clearTimeout(rec.timer);
    rec.left = Math.max(0, rec.left - (performance.now() - rec.at));
    rec.timer = 0;
  }

  function resumeToast(id: number): void {
    const rec = toastTimers.get(id);
    if (!rec || rec.timer) return;
    if (rec.left <= 0) {
      dropToast(id);
      return;
    }
    rec.at = performance.now();
    rec.timer = window.setTimeout(() => dropToast(id), rec.left);
  }

  const notices = ref<NoticeItem[]>([]);
  const noticesOpen = ref(false);
  const unreadCount = computed(() => notices.value.filter((n) => !n.read).length);

  function openNotices(show: boolean): void {
    noticesOpen.value = show;
    if (show && unreadCount.value > 0) notices.value = notices.value.map((n) => ({ ...n, read: true }));
  }

  function clearNotices(): void {
    notices.value = [];
  }

  function notify(text: string, type: ToastItem['type'] = 'ok', ms?: number): void {
    const id = ++toastSeq;
    const shown = tToast(text, locale.value);
    const life = ms ?? (type === 'err' ? 8000 : 3000);
    // 同时最多留 6 条，超过就从最旧的丢；被挤掉的连计时器一起收走
    for (const old of toasts.value.slice(0, Math.max(0, toasts.value.length - 5))) dropToast(old.id);
    toasts.value = [...toasts.value, { id, text: shown, type, life }];
    armToast(id, life);
    notices.value = [{ id, text: shown, type, at: Date.now(), read: noticesOpen.value }, ...notices.value].slice(0, 200);
  }

  function dispose(): void {
    for (const rec of toastTimers.values()) {
      window.clearTimeout(rec.timer);
    }
    toastTimers.clear();
  }

  return {
    toasts,
    dropToast,
    pauseToast,
    resumeToast,
    notices,
    noticesOpen,
    unreadCount,
    openNotices,
    clearNotices,
    notify,
    dispose,
  };
}
