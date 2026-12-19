import { computed, ref, type Ref } from 'vue';
import type { LogLine } from '../types';

export interface UseLogViewerOptions {
  activeView: Ref<string>;
  notify: (text: string, type?: 'ok' | 'warn' | 'err' | 'info', ms?: number) => void;
}

export function useLogViewer(options: UseLogViewerOptions) {
  const logLines = ref<LogLine[]>([]);
  const logLevel = ref<'all' | 'warn' | 'error'>('all');
  const logDir = ref('');
  const logBytes = ref(0);
  const logFileCount = ref(0);
  /** 完整文件模式下显示原始行文本；null 表示看内存缓冲 */
  const logFull = ref<string[] | null>(null);
  const confirmClearLog = ref(false);
  let logTimer: number | null = null;

  const logFiltered = computed(() => {
    if (logLevel.value === 'all') return logLines.value;
    if (logLevel.value === 'warn') return logLines.value.filter((l) => l.level === 'warn' || l.level === 'error');
    return logLines.value.filter((l) => l.level === 'error');
  });

  function stopLogTimer(): void {
    if (logTimer !== null) {
      window.clearInterval(logTimer);
      logTimer = null;
    }
  }

  function startLogTimer(): void {
    stopLogTimer();
    // 日志在界面上是「看着它涨」的东西，2.5 秒刷新一次足够，也不会跟下载进度抢 CPU
    logTimer = window.setInterval(() => {
      if (options.activeView.value === 'diag' && !logFull.value) void refreshLogs();
    }, 2500);
  }

  async function refreshLogs(): Promise<void> {
    const tail = await window.api.logTail(200);
    if (tail.ok) {
      logLines.value = tail.lines ?? [];
      logDir.value = tail.dir ?? logDir.value;
    }
    const stats = await window.api.logStats();
    if (stats.ok) {
      logBytes.value = stats.bytes;
      logFileCount.value = stats.files.length;
      logDir.value = stats.dir;
    }
  }

  async function showFullLog(): Promise<void> {
    const result = await window.api.logRead(1000);
    if (!result.ok) {
      options.notify(result.message ?? '读取日志失败', 'err');
      return;
    }
    logFull.value = result.lines ?? [];
  }

  function backToTail(): void {
    logFull.value = null;
    void refreshLogs();
  }

  async function openLogDir(): Promise<void> {
    const result = await window.api.logOpenDir();
    if (!result.ok) options.notify('打不开日志目录', 'err');
  }

  async function clearTodayLog(): Promise<void> {
    const result = await window.api.logClear();
    confirmClearLog.value = false;
    if (!result.ok) {
      options.notify(result.message ?? '清空失败', 'err');
      return;
    }
    logFull.value = null;
    await refreshLogs();
    options.notify('今天的日志已清空');
  }

  return {
    logLines,
    logLevel,
    logDir,
    logBytes,
    logFileCount,
    logFull,
    confirmClearLog,
    logFiltered,
    startLogTimer,
    stopLogTimer,
    refreshLogs,
    showFullLog,
    backToTail,
    openLogDir,
    clearTodayLog,
  };
}
