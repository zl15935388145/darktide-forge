import { app, BrowserWindow } from 'electron';
// electron-updater 是 CJS 包，用默认导入再解构才能在 ESM 主进程里稳定拿到 autoUpdater
import electronUpdater from 'electron-updater';

const { autoUpdater } = electronUpdater;

export type UpdateState =
  | { status: 'dev' }
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'latest'; version: string }
  | { status: 'available'; version: string; notes: string }
  | { status: 'downloading'; percent: number }
  | { status: 'ready'; version: string }
  | { status: 'error'; message: string };

let state: UpdateState = { status: 'idle' };
let wired = false;

function broadcast(next: UpdateState): void {
  state = next;
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('update:state', next);
  }
}

function textOf(value: unknown): string {
  if (typeof value === 'string') return value;
  // releaseNotes 可能是 string，也可能是 [{version, note}] 数组
  if (Array.isArray(value)) {
    return value
      .map((n) => (n && typeof n === 'object' ? String((n as { note?: unknown }).note ?? '') : String(n)))
      .filter(Boolean)
      .join('\n');
  }
  return '';
}

/**
 * 只监听事件、不主动发起检查；autoDownload 关掉，
 * 让用户在界面上自己决定要不要下载，避免后台偷跑几百兆。
 */
export function initUpdater(): void {
  if (wired) return;
  wired = true;

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => broadcast({ status: 'checking' }));

  autoUpdater.on('update-available', (info) => {
    broadcast({ status: 'available', version: info.version, notes: textOf(info.releaseNotes) });
  });

  autoUpdater.on('update-not-available', () => {
    broadcast({ status: 'latest', version: app.getVersion() });
  });

  autoUpdater.on('download-progress', (p) => {
    broadcast({ status: 'downloading', percent: Math.max(0, Math.min(100, Math.round(p.percent))) });
  });

  autoUpdater.on('update-downloaded', (info) => {
    broadcast({ status: 'ready', version: info.version });
  });

  autoUpdater.on('error', (err) => {
    broadcast({ status: 'error', message: friendlyError(err) });
  });
}

function friendlyError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  // 最常见的三种：没发版、连不上 GitHub、装了 zip 版没法自动更新
  if (/404|Cannot find latest|No published versions/i.test(raw)) return '还没有发布过新版本（GitHub Releases 里找不到）';
  if (/ENOTFOUND|ETIMEDOUT|ECONNREFUSED|getaddrinfo/i.test(raw)) return '连不上 GitHub，检查网络或代理后再试';
  if (/releases\.atom|HttpError: 403/i.test(raw)) return 'GitHub 拒绝访问（仓库还没公开或还没发 Release）';
  if (/not supported|ZIP/i.test(raw)) return '当前是免安装版，自动更新只对 NSIS 安装版生效';
  return raw;
}

/** 开发模式没有 app-update.yml，检查必然报错，直接告诉用户别在 dev 里等 */
export function canUpdate(): boolean {
  return app.isPackaged;
}

export async function checkForUpdates(): Promise<UpdateState> {
  if (!canUpdate()) {
    broadcast({ status: 'dev' });
    return state;
  }
  initUpdater();
  try {
    await autoUpdater.checkForUpdates();
  } catch (err) {
    broadcast({ status: 'error', message: friendlyError(err) });
  }
  return state;
}

export async function downloadUpdate(): Promise<UpdateState> {
  if (state.status !== 'available') return state;
  try {
    broadcast({ status: 'downloading', percent: 0 });
    await autoUpdater.downloadUpdate();
  } catch (err) {
    broadcast({ status: 'error', message: friendlyError(err) });
  }
  return state;
}

export function installUpdate(): void {
  if (state.status !== 'ready') return;
  // isSilent 让 NSIS 静默覆盖安装，isForceRunAfter 装完自己重新起来
  autoUpdater.quitAndInstall(true, true);
}

export function currentState(): UpdateState {
  return canUpdate() ? state : { status: 'dev' };
}