/**
 * 主进程入口。
 *
 * 职责边界：所有文件系统操作、路径判断、写盘都在这里；
 * 渲染进程只拿到 JSON，拿不到 fs，也拿不到游戏路径以外的任何东西。
 */
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, net, shell, Tray } from 'electron';
import { mkdir, readFile, readdir, rm, stat, statfs, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, dirname, extname, join, parse, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { platform, release } from 'node:os';
import { spawn } from 'node:child_process';
import {
  parseLoadOrder,
  setKnownFolders,
  listMods,
  setEnabled,
  setEnabledMany,
  moveMod,
  reorderMods,
  disableAll,
  checkOrder,
  findUnlisted,
  removeMod,
  appendMod,
  dedupeMods,
  moveModAfter,
  removeMissingRows,
  removeReservedRows,
  isReservedFolder,
  appendUnlistedRows,
  moveModsToTop,
  buildOrderFromScratch,
  writeFileAtomic,
  readTextFile,
} from '../core/loadOrder.ts';
import { createJsonStore } from '../core/jsonStore.ts';
import { autoSortMods } from '../core/autoOrder.ts';
import { isMovePosition, moveMods, type MovePosition } from '../core/moveMods.ts';
import { activeRules, mandatoryHead, orderPairs, parseRules, ruleFindings, setActiveRules, type DarktideRules } from '../core/modRules.ts';
import {
  EMPTY_RULES_UPDATE_STATE,
  fetchUpstreamRules,
  gameStampOf,
  isNewerRulesVersion,
  isRulesUpdateDue,
  parseRulesUpdateState,
  type RulesUpdateState,
} from '../core/rulesUpdate.ts';
import { invalidateScanCache, isSafeFolderName, probeGame, readModInfo, scanMods } from '../core/scanMods.ts';
import { looksLikeGameDir } from '../core/gameDirectory.ts';
import { checkDependencies, dependencyMapOf } from '../core/deps.ts';
import { checkDiagnose, formatDiagnoseReport } from '../core/diagnose.ts';
import type { DiagnoseFacts, DiagnoseResult } from '../core/diagnose.ts';
import { Logger } from './logger.ts';
import { setMainLang, tm } from './i18n.ts';
import { planFromEntries } from '../core/zipPlan.ts';
import { modFilePageUrl } from '../core/download.ts';
import {
  buildCsv,
  buildManifest,
  buildPackReadme,
  manifestJson,
  packFileName,
  tableFileName,
  type ExportModRow,
} from '../core/export.ts';
import { checkForUpdates, currentState, downloadUpdate, initUpdater, installUpdate } from './updater.ts';
import {
  buildModSearchQuery,
  DARKTIDE_GAME,
  nexusGraphql,
  nexusQuota,
  nexusRequest,
  nexusSetTracked,
  nexusTrackedList,
  parseFileList,
  parseMod,
  parseModList,
  parseModSearch,
  parseUser,
  sortFileList,
  totalCountOf,
  type ModSortKey,
  type NexusMod,
} from '../core/nexus.ts';
import { installMany, previewFolder, readArchive, readSourceMeta, uninstallMod } from '../core/install.ts';
import { detectModLoader, installModLoader } from '../core/modLoader.ts';
import { isInsideDir } from '../core/pathGuard.ts';
import { configureSevenZip, findSevenZip } from '../core/sevenZip.ts';
import { writeModPack } from '../core/packWriter.ts';
import { parseModInfo, pendingUpdates, pickMainFile, planUpdates } from '../core/updates.ts';
import type { ModInfo, UpdateRow, VersionRef } from '../core/updates.ts';
import { pickItemsFromDrop } from '../core/dropPaths.ts';
import { findModFolders } from '../core/folderMod.ts';
import { parseNxmUrl } from '../core/nxm.ts';
import {
  MAX_TAG_GROUPS,
  countTags,
  indexTagName,
  mergeTagGroups,
  normalizeTagName,
  removeTagEverywhere,
  renameTagEverywhere,
} from '../core/tagGroups.ts';
import { camelFallbackKeywords, toSearchQuery } from '../core/searchQuery.ts';
import { decideAutoLink, searchNameFor } from '../core/autoLink.ts';
import { cacheFileNames, normalizeCacheCleanupKinds, CACHE_CLEANUP_KINDS, type CacheCleanupKind } from '../core/cacheCleanup.ts';
import { mergeLinkMiss, parseLinkMisses, type LinkMiss } from '../core/autoLinkMisses.ts';
import { sanitizeUpdateCache, type UpdateCache } from '../core/updateCache.ts';
import { modIdFromHomepage, modPageUrl, parseModIdInput } from '../core/nexusLink.ts';
import { applyOverride, isEmptyOverride, normalizeOverride, OVERRIDE_FIELDS, type ModOverride } from '../core/overrides.ts';
import { parseModDatabase, type ModDbEntry } from '../core/modDb.ts';
import {
  mergeNetDetail,
  netDetailFromCandidate,
  netDetailFromNexus,
  netDetailUsable,
  type ModNetDetail,
} from '../core/netDetail.ts';
import {
  dtkitPatchArgs,
  parseSteamAppId,
  PATCH_TOOL_CANDIDATES,
  planGameLaunch,
  planModToggle,
  SKIP_LAUNCHER_ARGS,
  steamLaunchUrl,
  tasklistShowsGame,
} from '../core/gamePatch.ts';
import type { InstalledMod } from '../core/types.ts';
import { cacheKey, splitForTranslate, translateCached, translateText } from '../core/youdao.ts';
import type { TranslateCache } from '../core/youdao.ts';
import { ensureLoaded as ensureOfflineLoaded, onOfflineStatusChange, setOfflineLogger, status as offlineStatus, translateOffline } from './offlineTranslate.ts';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

interface Settings {
  gamePath: string;
  theme: 'dark' | 'light' | 'deep' | 'tundra' | 'dusk' | 'sand';
  /** 背景模式：none 纯色底；四个内置壁纸名；custom 用自选图片 */
  bgMode: 'none' | 'vermilion' | 'ash' | 'gilt' | 'void' | 'custom';
  /** 自定义壁纸的本地绝对路径，仅 bgMode === 'custom' 时有意义 */
  bgImage: string;
  /** 背景可见度 0-100 */
  bgOpacity: number;
  /** 界面缩放倍数，1 = 100% */
  uiScale: number;
  /** Nexus 个人 API Key；只存在本机的 settings.json 里，不上传任何地方 */
  apiKey: string;
  /** 上次校验成功的账号信息，用来在界面上显示「高级会员 / 免费账号」而不用每次请求 */
  account: { name: string; isPremium: boolean } | null;
  /** 下载完直接装进 mods/，跳掉手动「进安装清单」 */
  autoInstall: boolean;
  /** 自动装完顺手写进 mod_load_order.txt；关掉就写 `--` 前缀（装上但停用） */
  autoEnable: boolean;
  /**
   * 启动 6 秒后静默查一遍模组更新。
   * 默认关：每个模组一次 Nexus 请求，40 个模组启动一次就是 40 次配额，
   * 免费账号每小时只有 2500 次，天天开应用很快就吃掉。要查点工具栏的按钮。
   */
  checkUpdateOnStart: boolean;
  /** 启动 / 游戏更新 / 满 24 小时自动检查社区规则包（规则表运行时从上游拉取，不随包分发） */
  rulesAutoUpdate: boolean;
  /**
   * 翻译：engine 决定走哪条路 —— offline 在本机 CPU 上跑模型，不联网不花钱；
   * youdao 走有道智云，质量更好但要密钥、按次计费、受 QPS 限制。
   * 密钥同样只存本机；enabled 控制详情里要不要显示「译成中文」。
   */
  translate: { appKey: string; appSecret: string; enabled: boolean; names: boolean; engine: 'offline' | 'youdao' };
  /** 点关闭按钮只收进托盘，不退出（下载队列还在跑的时候尤其需要） */
  trayOnClose: boolean;
  /** 开机自启。开发模式下写的是 electron.exe，只有打包版真正有意义 */
  autoLaunch: boolean;
  /**
   * 跳过游戏启动器：勾上后「启动游戏」直接起 binaries/Darktide.exe 并带上启动器
   * 本该转给游戏的那几个参数，少点一次「开始」。不修改任何游戏文件。
   */
  skipLauncher: boolean;
  /** 通知气泡从哪个角出现：br 右下（默认）/ bl 左下 / tr 右上 / tl 左上 */
  toastPos: 'br' | 'bl' | 'tr' | 'tl';
  /** 启动时回到上次停留的页面；关掉就固定从「已安装」进入 */
  restoreLastView: boolean;
  /**
   * 新手引导是否已看过（跳过也算）。
   * 只影响首次启动要不要自动弹，重看入口在设置 → 常规，不看这一项。
   */
  onboarded: boolean;
  /** 界面语言：auto 跟随系统（zh* → 中文，其余英文）；zh/en 为手动锁定 */
  language: 'auto' | 'zh' | 'en';
}

/** 落在 userData/mod-db.json 里的精简模组资料库：只留界面用得到的字段 */
interface ModDbStore {
  entries: ModDbEntry[];
  /** 数据库自称的版本号 */
  version: string;
  importedAt: number;
  /** 导入时的文件名，界面上显示来源 */
  source: string;
}

/** 外观 patch：界面上每次只改一项，带哪一项就改哪一项 */
interface AppearancePatch {
  theme?: Settings['theme'];
  bgMode?: Settings['bgMode'];
  bgImage?: string;
  bgOpacity?: number;
  uiScale?: number;
}

const THEMES: readonly string[] = ['dark', 'light', 'deep', 'tundra', 'dusk', 'sand'];
const BG_MODES: readonly string[] = ['none', 'vermilion', 'ash', 'gilt', 'void', 'custom'];

const DEFAULT_SETTINGS: Settings = {
  gamePath: '',
  theme: 'dark',
  bgMode: 'none',
  bgImage: '',
  bgOpacity: 35,
  uiScale: 1,
  apiKey: '',
  account: null,
  autoInstall: true,
  autoEnable: true,
  // 默认不在启动时自动查更新：一次启动就是几十次 Nexus 请求
  checkUpdateOnStart: false,
  // 默认自动检查社区规则包：它关系游戏能否正常启动，而且每 24 小时最多一次请求
  rulesAutoUpdate: true,
  // 默认走离线：免费、不需要密钥、不上传任何东西。想换有道在翻译中心切
  translate: { appKey: '', appSecret: '', enabled: true, names: true, engine: 'offline' },
  trayOnClose: false,
  autoLaunch: false,
  // 默认走启动器：直启 exe 要多带一串参数，游戏更新后可能失效，想省这一步自己勾
  skipLauncher: false,
  // 通知沿用以前的右下角；想换位置在设置里点四角示意图
  toastPos: 'br',
  // 默认不恢复上次页面：装完模组顺手点到设置页，下次开机不该直接落在设置上
  restoreLastView: false,
  // 没看过引导：第一次启动自动弹一次
  onboarded: false,
  // 界面语言跟随系统：中文系统出中文，其余出英文
  language: 'auto',
};

let settingsCache: Settings | null = null;

function cloneDefaultSettings(): Settings {
  return {
    ...DEFAULT_SETTINGS,
    translate: { ...DEFAULT_SETTINGS.translate },
  };
}

/* ---------- 日志 ----------
 * 主进程里到处都要记一笔，用三个薄封装统一入口：
 * 日志器本身在 whenReady 里才创建（依赖 app.getPath），之前的调用直接丢掉也不该崩。
 */
let appLogger: Logger | null = null;

const logsDir = (): string => join(app.getPath('userData'), 'logs');

function logInfo(message: string, meta?: unknown): void {
  appLogger?.info(message, meta);
}

function logWarn(message: string, meta?: unknown): void {
  appLogger?.warn(message, meta);
}

function logError(message: string, meta?: unknown): void {
  appLogger?.error(message, meta);
}

// 离线翻译模块自己不知道日志器在哪，把这三个入口交给它，日志格式保持一致
setOfflineLogger({ info: logInfo, warn: logWarn, error: logError });

function settingsFile(): string {
  return join(app.getPath('userData'), 'settings.json');
}

/** 把异常变成能直接给用户看的一句话：底层报错里常带整段堆栈，界面上放不下 */
function describeError(err: unknown): string {
  if (err instanceof Error) return err.message;
  return typeof err === 'string' ? err : '未知错误';
}

// ---------- 社区规则包（运行时从上游读取，不随程序分发） ----------

/** 本机规则包：解析后的规则表 + 来源信息 */
interface RulesStore {
  version: string;
  importedAt: number;
  source: string;
  rules: DarktideRules;
}

interface RulesStatusPayload {
  ok: true;
  imported: boolean;
  version: string;
  importedAt: number;
  source: string;
  counts: { obsolete: number; mandatory: number; orderRules: number; conflicts: number; dependencies: number };
  /** 上次成功检查上游的时间；0 表示还没查过 */
  lastCheckedAt: number;
  /** 上次查到的上游版本（可能比本地旧或相同） */
  latestVersion: string;
  /** 上游是否已经有比本机更新的版本还没装上（正常自动更新后会立刻装好） */
  updateAvailable: boolean;
}

interface RulesCheckUpdateResult {
  ok: boolean;
  /** 自动检查被 24 小时节流 / 开关挡住，没发请求 */
  skipped?: boolean;
  /** 这次真的把新规则写到本机了 */
  updated?: boolean;
  /** 查过且本地已经是最新（或本地比上游还新） */
  upToDate?: boolean;
  previousVersion?: string;
  message?: string;
  status: RulesStatusPayload;
}

const rulesFile = (): string => join(app.getPath('userData'), 'community-rules.json');
const rulesUpdateStateFile = (): string => join(app.getPath('userData'), 'rules-update-state.json');
let rulesStoreCache: RulesStore | null | undefined;
let rulesUpdateStateCache: RulesUpdateState | null = null;
let rulesUpdateInFlight: Promise<RulesCheckUpdateResult> | null = null;
/** 当前在飞的是不是自动检查；手动点「检查更新」不能被自动检查的节流结果吞掉 */
let rulesUpdateInFlightAuto = false;
/**
 * 走 Electron 的 Chromium 网络栈，不用 Node 自带的 undici fetch：
 * Node 只信它内置的根证书，本机代理（如 SteamTools / 公司代理）换过证书时会报
 * UNABLE_TO_VERIFY_LEAF_SIGNATURE；Chromium 会读系统证书库和系统代理设置。
 */
const rulesNetFetch: typeof fetch = (input, init) =>
  net.fetch(
    typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url,
    init as Parameters<typeof net.fetch>[1],
  ) as Promise<Response>;

/**
 * 上游数据文件的页面地址：社区规则表、模组中文名库都在同一个上游目录里。
 * 白名单键，别的值一律不认 —— 免得这个 IPC 被当成「打开任意网址」的通道。
 * 自动更新走 rulesUpdate.ts 里的 raw URL，不经过浏览器下载页。
 */
const DATA_SOURCE_URLS: Record<string, string> = {
  rules: 'https://github.com/xsSplater/Darktide-Servo-Modquisitor-2/blob/main/SortingRules_and_ModDatabase/mandatory_obsolete_incompatible_dependencies.json',
  modDb: 'https://github.com/xsSplater/Darktide-Servo-Modquisitor-2/blob/main/SortingRules_and_ModDatabase/mod_database.json',
};

/** 界面上要显示的状态：导没导入、版本、各类规则条数、上次检查时间 */
function rulesStatusOf(
  store: RulesStore | null,
  state: RulesUpdateState = EMPTY_RULES_UPDATE_STATE,
): RulesStatusPayload {
  if (!store) {
    return {
      ok: true,
      imported: false,
      version: '',
      importedAt: 0,
      source: '',
      counts: { obsolete: 0, mandatory: 0, orderRules: 0, conflicts: 0, dependencies: 0 },
      lastCheckedAt: state.lastCheckedAt,
      latestVersion: state.latestVersion,
      updateAvailable: false,
    };
  }
  const r = store.rules;
  return {
    ok: true,
    imported: true,
    version: store.version,
    importedAt: store.importedAt,
    source: store.source,
    counts: {
      obsolete: r.obsolete_mods.length,
      mandatory: r.mandatory_order.length,
      orderRules: r.load_order.length,
      conflicts: r.incompatible_pairs.length,
      dependencies: r.dependencies.length,
    },
    lastCheckedAt: state.lastCheckedAt,
    latestVersion: state.latestVersion,
    updateAvailable: Boolean(state.latestVersion && isNewerRulesVersion(state.latestVersion, store.version)),
  };
}

async function loadRulesUpdateState(): Promise<RulesUpdateState> {
  if (rulesUpdateStateCache) return rulesUpdateStateCache;
  const raw = await readTextFile(rulesUpdateStateFile());
  if (!raw) {
    rulesUpdateStateCache = { ...EMPTY_RULES_UPDATE_STATE };
    return rulesUpdateStateCache;
  }
  try {
    rulesUpdateStateCache = parseRulesUpdateState(JSON.parse(raw));
  } catch {
    // 状态文件坏了只影响节流 / ETag，不影响本机规则本身
    rulesUpdateStateCache = { ...EMPTY_RULES_UPDATE_STATE };
  }
  return rulesUpdateStateCache;
}

async function saveRulesUpdateState(next: RulesUpdateState): Promise<void> {
  await writeFileAtomic(rulesUpdateStateFile(), JSON.stringify(next, null, 2), { backup: false });
  rulesUpdateStateCache = next;
}

/** Darktide.exe 的 mtime+size 指纹；游戏更新后二进制时间与大小会变，用来触发规则检查 */
async function gameStampFor(gamePath: string): Promise<string> {
  if (!gamePath) return '';
  const info = await stat(join(gamePath, 'binaries', 'Darktide.exe')).catch(() => null);
  return gameStampOf(info);
}

/**
 * 读本机那份规则包并设为当前生效的规则表。
 *
 * 每次调用都先看缓存：诊断、排序、规则页三处都会调它，没必要反复读盘。
 * 文件不存在、不是 JSON、字段全丢 —— 一律当作「没导入」，退回空表。
 */
async function loadRulesStore(): Promise<RulesStore | null> {
  if (rulesStoreCache !== undefined) return rulesStoreCache;
  const raw = await readTextFile(rulesFile());
  if (!raw) {
    rulesStoreCache = null;
    setActiveRules(null);
    return null;
  }
  try {
    const saved = JSON.parse(raw) as Partial<RulesStore>;
    const parsed = parseRules(saved?.rules);
    if (!parsed.ok) {
      rulesStoreCache = null;
      setActiveRules(null);
      return null;
    }
    const store: RulesStore = {
      version: parsed.rules.version,
      importedAt: typeof saved.importedAt === 'number' ? saved.importedAt : 0,
      source: typeof saved.source === 'string' ? saved.source : '',
      rules: parsed.rules,
    };
    rulesStoreCache = store;
    setActiveRules(store.rules);
    return store;
  } catch {
    // 文件坏了就当没导入：界面上会提示重新导入，不能因此让程序起不来
    rulesStoreCache = null;
    setActiveRules(null);
    return null;
  }
}

/**
 * 检查并更新社区规则包。
 *
 * 手动 force 检查不看节流；自动检查要同时满足：开关开着、距上次成功检查满 24 小时
 * 或 Darktide.exe 指纹变化。网络 / 解析 / 写盘任何一步失败都不覆盖旧规则。
 */
async function runRulesUpdate(auto: boolean): Promise<RulesCheckUpdateResult> {
  const settings = await loadSettings();
  const store = await loadRulesStore();
  const state = await loadRulesUpdateState();
  const gameStamp = await gameStampFor(settings.gamePath);
  const now = Date.now();

  if (auto) {
    if (!settings.rulesAutoUpdate) {
      return { ok: true, skipped: true, status: rulesStatusOf(store, state) };
    }
    if (!isRulesUpdateDue(state, gameStamp, now)) {
      return { ok: true, skipped: true, status: rulesStatusOf(store, state) };
    }
  }

  // 只有本地规则版本和上次拉到的版本一致时才带 ETag：否则可能拿到 304 却错过手动导入的旧版
  const conditional = Boolean(store && state.etag && state.latestVersion && state.latestVersion === store.version);
  const fetched = await fetchUpstreamRules({
    fetchImpl: rulesNetFetch,
    userAgent: `darktide-forge/${app.getVersion()}`,
    etag: conditional ? state.etag : '',
    lastModified: conditional ? state.lastModified : '',
  });

  if (!fetched.ok) {
    logWarn('检查规则包更新失败', { message: fetched.message, auto });
    return { ok: false, message: fetched.message, status: rulesStatusOf(store, state) };
  }

  const baseState: RulesUpdateState = { ...state, lastCheckedAt: now, gameStamp };
  const persistState = async (next: RulesUpdateState): Promise<void> => {
    try {
      await saveRulesUpdateState(next);
    } catch (err) {
      logWarn('保存规则检查状态失败', { error: describeError(err) });
    }
  };

  if (fetched.notModified) {
    const nextState = store ? { ...baseState, latestVersion: store.version } : baseState;
    await persistState(nextState);
    logInfo('规则包检查：已是最新（304）', { version: store?.version ?? '', auto });
    return { ok: true, updated: false, upToDate: true, status: rulesStatusOf(store, nextState) };
  }

  const remote = fetched.rules;
  const currentVersion = store?.version ?? '';
  const nextStateWithMeta: RulesUpdateState = {
    ...baseState,
    etag: fetched.etag,
    lastModified: fetched.lastModified,
    latestVersion: remote.version,
  };

  if (!isNewerRulesVersion(remote.version, currentVersion)) {
    await persistState(nextStateWithMeta);
    logInfo('规则包检查：已是最新', { local: currentVersion, remote: remote.version, auto });
    return { ok: true, updated: false, upToDate: true, status: rulesStatusOf(store, nextStateWithMeta) };
  }

  const nextStore: RulesStore = {
    version: remote.version,
    importedAt: now,
    source: 'Servo-Modquisitor',
    rules: remote,
  };
  try {
    await writeFileAtomic(rulesFile(), JSON.stringify(nextStore));
  } catch (err) {
    const message = `写入规则包失败：${describeError(err)}`;
    logError('写入规则包失败', { message });
    return { ok: false, message, status: rulesStatusOf(store, state) };
  }
  rulesStoreCache = nextStore;
  setActiveRules(nextStore.rules);
  await persistState(nextStateWithMeta);
  logInfo('规则包已更新', {
    previous: currentVersion,
    version: nextStore.version,
    obsolete: remote.obsolete_mods.length,
    orderRules: remote.load_order.length,
    conflicts: remote.incompatible_pairs.length,
    auto,
  });
  return {
    ok: true,
    updated: true,
    previousVersion: currentVersion,
    status: rulesStatusOf(nextStore, nextStateWithMeta),
  };
}

function checkRulesUpdate(auto: boolean): Promise<RulesCheckUpdateResult> {
  if (rulesUpdateInFlight) {
    // 同一个来源直接共用；自动检查跑着时用户手动点检查，等它结束后再按 force 真查一次
    if (auto || !rulesUpdateInFlightAuto) return rulesUpdateInFlight;
    return rulesUpdateInFlight.catch(() => undefined).then(() => checkRulesUpdate(false));
  }
  rulesUpdateInFlightAuto = auto;
  rulesUpdateInFlight = runRulesUpdate(auto).finally(() => {
    rulesUpdateInFlight = null;
    rulesUpdateInFlightAuto = false;
  });
  return rulesUpdateInFlight;
}

async function loadSettings(): Promise<Settings> {
  // 已缓存也要同步一次语言：主进程里托盘菜单、确认框的文字靠它决定，
  // 而这个函数在启动流程里被调用的时机并不固定（托盘可能早于语言切换）
  if (settingsCache) {
    setMainLang(settingsCache.language);
    return settingsCache;
  }
  const raw = await readTextFile(settingsFile());
  if (!raw) {
    settingsCache = cloneDefaultSettings();
    return settingsCache;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<Settings>;
    // translate 是后加的对象字段，浅合并会让老配置拿到 undefined，这里单独兜一下
    settingsCache = {
      ...DEFAULT_SETTINGS,
      ...parsed,
      translate: {
        appKey: parsed.translate?.appKey ?? '',
        appSecret: parsed.translate?.appSecret ?? '',
        enabled: parsed.translate?.enabled ?? true,
        // 老配置里没有这一项：默认开，跟「简介自动翻译」保持一致
        names: parsed.translate?.names ?? true,
        // 老配置（只有有道）也切到离线：这条改动的目的就是「默认免费」，
        // 想切回去在翻译中心点一下即可，密钥不会丢
        engine: parsed.translate?.engine === 'youdao' ? 'youdao' : 'offline',
      },
      trayOnClose: parsed.trayOnClose === true,
      autoLaunch: parsed.autoLaunch === true,
      // 老配置没有这一项：按「走启动器」处理，勾过才直启 exe
      skipLauncher: parsed.skipLauncher === true,
      // 老配置里没有这一项：按「不自动查」处理，想开在设置里打开
      checkUpdateOnStart: parsed.checkUpdateOnStart === true,
      // 老配置里没有这一项：社区规则默认自动检查更新，不想自动拉可以在设置里关掉
      rulesAutoUpdate: parsed.rulesAutoUpdate !== false,
      toastPos: ['br', 'bl', 'tr', 'tl'].includes(parsed.toastPos as string)
        ? (parsed.toastPos as Settings['toastPos'])
        : 'br',
      restoreLastView: parsed.restoreLastView === true,
      // 老配置里根本没有这个字段：当作「看过」，别让升级后的老用户突然被弹一遍引导
      onboarded: typeof parsed.onboarded === 'boolean' ? parsed.onboarded : true,
    };
  } catch {
    // 配置坏了不能让应用起不来，回退默认值并保留原文件（下次写入会生成 .bak）
    settingsCache = cloneDefaultSettings();
  }
  // catch 里也会给 cache 赋值，但 TS 不认模块级变量的收窄，这里兜一层
  const resolved = settingsCache ?? cloneDefaultSettings();
  // 主进程里那几处交给系统画的文字（托盘菜单、卸载确认框、进度短语）跟着设置走
  setMainLang(resolved.language);
  return resolved;
}

async function saveSettings(next: Settings): Promise<void> {
  await mkdir(app.getPath('userData'), { recursive: true });
  // 配置同样走原子写 + .bak：用户手动设的路径丢了很难回想
  await writeFileAtomic(settingsFile(), JSON.stringify(next, null, 2));
  settingsCache = next;
}

/* ---------- 模组分类标签 ----------
 * 单独存一个 mod-tags.json，键是 mods/ 下的目录名（模组改名、换版本都不影响），
 * 不写进 info.json 也不写进 settings.json：前者是作者的元数据，后者是全局配置，
 * 混进去都会在覆盖安装或用户手动编辑时互相踩。
 */
function tagsFile(): string {
  return join(app.getPath('userData'), 'mod-tags.json');
}

/* 分类清单本身单独存一份：名字列表与「谁贴了哪些」分开，
 * 这样删掉最后一个使用者之后，分类还在，下次还能直接选它。 */
function tagGroupsFile(): string {
  return join(app.getPath('userData'), 'tag-groups.json');
}

const modTagsStore = createJsonStore<Record<string, string[]>>({
  file: tagsFile,
  fallback: () => ({}),
  parse: (parsed) => {
    const map: Record<string, string[]> = {};
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [folder, tags] of Object.entries(parsed as Record<string, unknown>)) {
        if (!isSafeFolderName(folder)) continue;
        const clean = normalizeTags(tags);
        if (clean.length > 0) map[folder] = clean;
      }
    }
    return map;
  },
});

const rawTagGroupsStore = createJsonStore<string[]>({
  file: tagGroupsFile,
  fallback: () => [],
  parse: (parsed) => (Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []),
});

let groupsCache: string[] | null = null;

/** 标签清洗：去空白、限长 20、最多 12 个、忽略大小写去重 */
function normalizeTags(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const out: string[] = [];
  for (const raw of input) {
    if (typeof raw !== 'string') continue;
    const tag = raw.replace(/\s+/g, ' ').trim().slice(0, 20);
    if (!tag) continue;
    if (out.some((existing) => existing.toLowerCase() === tag.toLowerCase())) continue;
    out.push(tag);
    if (out.length >= 12) break;
  }
  return out;
}

const loadModTags = (): Promise<Record<string, string[]>> => modTagsStore.load();
const saveModTags = (map: Record<string, string[]>): Promise<void> => modTagsStore.save(map);

/**
 * 读分类清单。老用户的 mod-tags.json 里已经有分类了，清单是空的，
 * 所以这里并一次「正在使用的分类」，不然升级上来会看到一屏空白。
 */
async function loadTagGroups(): Promise<string[]> {
  if (groupsCache) return groupsCache;
  const stored = await rawTagGroupsStore.load();
  const used: string[] = [];
  for (const tags of Object.values(await loadModTags())) used.push(...tags);
  groupsCache = mergeTagGroups(stored, used);
  return groupsCache;
}

async function saveTagGroups(groups: string[]): Promise<void> {
  await rawTagGroupsStore.save(groups);
  groupsCache = groups;
}

/** 贴/改分类时把名字登记进清单（清单里已有就什么都不做） */
async function ensureTagGroup(name: string): Promise<void> {
  const groups = await loadTagGroups();
  if (indexTagName(groups, name) >= 0) return;
  if (groups.length >= MAX_TAG_GROUPS) return;
  await saveTagGroups([...groups, name]);
}

/** 模组被卸载后清掉它的标签，免得下次装同名模组时莫名带着上次的分类 */
async function forgetTags(folders: string[]): Promise<void> {
  const map = { ...(await loadModTags()) };
  let touched = false;
  for (const folder of folders) {
    if (map[folder]) {
      delete map[folder];
      touched = true;
    }
  }
  if (touched) await saveModTags(map);
}

function modsDir(gamePath: string): string {
  return join(gamePath, 'mods');
}

function orderFile(gamePath: string): string {
  return join(modsDir(gamePath), 'mod_load_order.txt');
}

/** 一次读取顺序文件并给出解析结果，界面据此渲染版本号与启用状态 */
async function readOrderState(gamePath: string) {
  const file = orderFile(gamePath);
  const text = (await readTextFile(file)) ?? '';
  // 先告诉解析器磁盘上真实有哪些目录：`-- Healthbars` 这种带空格的禁用行要靠它对上号，
  // 否则会被当成注释，界面上那几个模组就凭空消失了
  const folders = await modFolderNames(gamePath);
  setKnownFolders(folders);
  const entries = parseLoadOrder(text, folders);
  return { file, text, entries, exists: text !== '' };
}

/** mods 目录下真实存在的子目录名（只要名字，不读 info.json，够判禁用行用） */
async function modFolderNames(gamePath: string): Promise<string[]> {
  try {
    const list = await readdir(modsDir(gamePath), { withFileTypes: true });
    return list.filter((e) => e.isDirectory()).map((e) => e.name);
  } catch {
    return [];
  }
}

// ---------- nxm:// 收到的下载请求 ----------

export interface PendingNxm {
  id: string;
  modId: number;
  fileId: number | null;
  key: string | null;
  expires: number | null;
  receivedAt: number;
  url: string;
}

function pendingFile(): string {
  return join(app.getPath('userData'), 'nxm-pending.json');
}

const pendingNxmStore = createJsonStore<PendingNxm[]>({
  file: pendingFile,
  fallback: () => [],
  parse: (parsed) => (Array.isArray(parsed) ? (parsed as PendingNxm[]) : []),
  // 保持旧行为：这个文件每次 load 都读盘，避免运行期间外部改动或手动编辑看不到
  cache: false,
});

const loadPending = (): Promise<PendingNxm[]> => pendingNxmStore.load();
const savePending = (items: PendingNxm[]): Promise<void> => pendingNxmStore.save(items);

/** 收到一条 nxm 链接：解析 → 去重 → 入队 → 通知界面。真正的下载等 Nexus 下载能力接上后复用这个队列 */
async function acceptNxmLink(rawUrl: string): Promise<{ ok: boolean; message?: string; item?: PendingNxm }> {
  const parsed = parseNxmUrl(rawUrl);
  if (!parsed.ok) return { ok: false, message: parsed.error };

  const items = await loadPending();
  const duplicate = items.find(
    (i) => i.modId === parsed.request.modId && i.fileId === parsed.request.fileId && i.key === parsed.request.key,
  );
  if (duplicate) return { ok: true, item: duplicate, message: '这条请求已经在队列里了' };

  const item: PendingNxm = {
    id: `${parsed.request.modId}-${parsed.request.fileId ?? 0}-${Date.now()}`,
    modId: parsed.request.modId,
    fileId: parsed.request.fileId,
    key: parsed.request.key,
    expires: parsed.request.expires,
    receivedAt: Date.now(),
    url: rawUrl,
  };

  await savePending([item, ...items].slice(0, 50));

  const win = BrowserWindow.getAllWindows()[0];
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
    win.webContents.send('nxm:received', item);
  }
  return { ok: true, item };
}

/**
 * 把 nxm:// 注册给本工具。
 *
 * 不自动做这件事：Vortex 之类工具通常已经占着这个协议，静默抢过来会让用户
 * 下次在网站点下载时莫名其妙进了我们的程序。所以只提供按钮，用户点才改。
 */
function registerNxmProtocol(): boolean {
  if (process.defaultApp && process.argv.length >= 2) {
    // 开发模式：注册的是 electron.exe + 应用目录，否则协议会拉起一个空壳
    return app.setAsDefaultProtocolClient('nxm', process.execPath, [resolve(process.argv[1])]);
  }
  return app.setAsDefaultProtocolClient('nxm');
}

function findNxmArg(argv: string[]): string | null {
  return argv.find((arg) => typeof arg === 'string' && arg.toLowerCase().startsWith('nxm://')) ?? null;
}

/** 内置 7za.exe（7z / tar / gz 等解包）：打包后在 resources/7z，开发时在 vendor/7z */
function sevenZipDir(): string {
  const packaged = join(process.resourcesPath, '7z');
  return existsSync(join(packaged, '7za.exe')) ? packaged : join(app.getAppPath(), 'vendor', '7z');
}

/* ---------------- 翻译：有道智云 ---------------- */

function translateCacheFile(): string {
  return join(app.getPath('userData'), 'translate-cache.json');
}

/** 译文缓存：模组的简介基本不变，翻一次能用很久；丢了也只是重新花一次额度 */
let translateCache: Map<string, string> | null = null;
let translateCacheTimer: NodeJS.Timeout | null = null;

async function loadTranslateCache(): Promise<Map<string, string>> {
  if (translateCache) return translateCache;
  const raw = await readTextFile(translateCacheFile());
  translateCache = new Map();
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      for (const [key, value] of Object.entries(parsed)) {
        if (typeof value === 'string') translateCache.set(key, value);
      }
    } catch {
      // 缓存坏了就当空，不挡翻译
    }
  }
  return translateCache;
}

/** 攒 1 秒写一次，别每翻一条就落盘 */
function scheduleTranslateCacheSave(): void {
  if (translateCacheTimer) return;
  translateCacheTimer = setTimeout(() => {
    translateCacheTimer = null;
    const entries = Object.fromEntries(translateCache ?? []);
    void writeFileAtomic(translateCacheFile(), JSON.stringify(entries)).catch(() => {});
  }, 1000);
}

const translateStore: TranslateCache = {
  // get/set 必须等缓存真正读完再操作：以前 get 里 fire-and-forget 地开始读盘，
  // 冷启动第一次查询拿到空，于是已经存过的简介译文也会被当成没翻过，白拉一次离线模型
  get: async (key) => (await loadTranslateCache()).get(key) ?? null,
  set: async (key, value) => {
    const cache = await loadTranslateCache();
    cache.set(key, value);
    scheduleTranslateCacheSave();
  },
};

/** 申请页面：用户在控制台建应用、绑定「文本翻译」实例后拿 ID 与密钥 */
const YOUDAO_CONSOLE = 'https://ai.youdao.com/console/#/app-overview';

/**
 * 所有翻译请求在主进程排一条队，实测出来的两个硬数字：
 * - 免费档每 200ms 连打，第 6 次就开始 411（约 5 QPS 封顶）；
 * - 411 之后大约 3 秒才恢复。
 * 所以这里固定 400ms 一条（2.5 QPS，留一半余量），撞到 411 就退避 1.5 秒重试。
 * 排队放在主进程而不是渲染层：简介和名称是两个调用方，各自限速会互相把对方打进 411。
 */
const TRANSLATE_MIN_GAP_MS = 400;
const TRANSLATE_RETRY_MS = 1500;
const TRANSLATE_MAX_RETRY = 4;

let translateChain: Promise<unknown> = Promise.resolve();
let lastTranslateAt = 0;

function queueTranslate<T>(task: () => Promise<T>, minGap = TRANSLATE_MIN_GAP_MS): Promise<T> {
  const run = translateChain.then(async () => {
    // 离线引擎不占接口配额，翻译一条要 0.3–1.5 秒，本来就不用额外等
    const wait = minGap - (Date.now() - lastTranslateAt);
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    try {
      return await task();
    } finally {
      lastTranslateAt = Date.now();
    }
  });
  // 队列本身不能因为某一条任务抛错就断掉，后面排队的还得继续跑
  translateChain = run.catch(() => undefined);
  return run;
}

/**
 * 离线引擎的缓存键前缀。
 * 有道与离线是两套模型，同一句英文会翻出不同结果；不分开存的话，
 * 换了引擎会读到对方留下的旧译文，还以为新引擎坏了。
 */
const OFFLINE_CACHE_PREFIX = 'offline\u0000';

/**
 * 译文后处理的版本号。改了 tidyOfflineTranslation 就 +1：
 * 旧缓存是按老规则存的，不失效的话界面会一直显示上一版的毛病（比如中文里多余的空格）。
 * 重翻只是花 CPU，不像有道那样花额度，所以放心让它们排队重来。
 */
const OFFLINE_CACHE_VERSION = 1;

/** 离线单段上限：模型是句子级翻译，一次塞 4500 字符只会截断，900 字符约 250 个英文词 */
const OFFLINE_CHUNK_CHARS = 900;

/** 同一段文本正在翻译时共用同一个任务，避免切换到详情/刷新列表时重复跑一遍模型 */
const offlinePending = new Map<string, Promise<{ ok: boolean; translation?: string; message?: string; errorCode?: string }>>();

async function runOfflineTranslate(
  text: string,
): Promise<{ ok: boolean; translation?: string; message?: string; errorCode?: string }> {
  const key = `${OFFLINE_CACHE_PREFIX}v${OFFLINE_CACHE_VERSION}\u0000` + cacheKey(text, 'zh-CHS');
  const hit = await translateStore.get(key);
  if (hit) return { ok: true, translation: hit, errorCode: 'offline' };
  const pending = offlinePending.get(key);
  if (pending) return pending;

  const job = (async (): Promise<{ ok: boolean; translation?: string; message?: string; errorCode?: string }> => {
    const chunks = splitForTranslate(text, OFFLINE_CHUNK_CHARS);
    const parts: string[] = [];
    for (const chunk of chunks) {
      try {
        const translated = await queueTranslate(() => translateOffline(chunk), 0);
        parts.push(translated);
      } catch (err) {
        const reason = (err as Error).message || '离线翻译失败';
        logWarn('离线翻译失败', { reason });
        return { ok: false, message: `离线翻译失败：${reason}` };
      }
    }

    const merged = parts.filter((p) => p.trim()).join('\n\n');
    if (!merged) return { ok: false, message: '离线模型没有返回译文' };
    await translateStore.set(key, merged);
    return { ok: true, translation: merged, errorCode: 'offline' };
  })();
  offlinePending.set(key, job);
  try {
    return await job;
  } finally {
    offlinePending.delete(key);
  }
}

async function runTranslate(
  text: string,
): Promise<{ ok: boolean; translation?: string; message?: string; errorCode?: string }> {
  const { translate } = await loadSettings();
  if (!text.trim()) return { ok: false, message: '没有可翻译的文本' };

  if (translate.engine === 'offline') return runOfflineTranslate(text);

  if (!translate.appKey || !translate.appSecret) {
    return { ok: false, message: '还没填有道的应用 ID 与应用密钥' };
  }

  for (let attempt = 0; attempt <= TRANSLATE_MAX_RETRY; attempt++) {
    const result = await queueTranslate(() =>
      translateCached(text, { appKey: translate.appKey, appSecret: translate.appSecret, to: 'zh-CHS' }, translateStore),
    );
    if (result.ok) {
      return { ok: true, translation: result.translation, errorCode: result.errorCode };
    }
    // 只有「频率受限」值得等：其他错误（密钥错、欠费、文本过长）等多久都一样
    if (result.errorCode !== '411' || attempt === TRANSLATE_MAX_RETRY) {
      logWarn('翻译失败', { errorCode: result.errorCode ?? '-', message: result.message ?? '-' });
      return { ok: false, message: result.message, errorCode: result.errorCode };
    }
    await new Promise((resolve) => setTimeout(resolve, TRANSLATE_RETRY_MS));
  }
  // 理论上走不到，兜一个免得 TS 报「函数可能没有返回值」
  return { ok: false, message: '翻译失败' };
}


/**
 * 一次完整的扫描：顺序文件 → mods 目录 → 顺序问题 + 依赖问题。
 *
 * 「已安装」页和「诊断」页都要这一份结果，抽出来是为了两边的口径永远一致 ——
 * 同一个 mods 目录，页面显示「没问题」而诊断说「有 3 个错」是最难查的那类 bug。
 */
type ScanAllResult = {
  state: Awaited<ReturnType<typeof readOrderState>>;
  list: InstalledMod[];
  issues: ReturnType<typeof checkOrder>;
  depProblems: ReturnType<typeof checkDependencies>;
};

const scanAllInFlight = new Map<string, Promise<ScanAllResult>>();

async function scanAll(gamePath: string): Promise<ScanAllResult> {
  const key = process.platform === 'win32' ? gamePath.toLowerCase() : gamePath;
  const existing = scanAllInFlight.get(key);
  if (existing) return existing;

  const task = (async (): Promise<ScanAllResult> => {
    const state = await readOrderState(gamePath);
    const mods = listMods(state.entries);
    const order = new Map<string, { enabled: boolean; index: number }>();
    // 重复行不能互相覆盖：位置按第一次出现算（与 checkOrder 一致），任一行启用就算启用
    mods.forEach((m, index) => {
      const k = m.name.toLowerCase();
      const prev = order.get(k);
      if (prev) prev.enabled = prev.enabled || m.enabled;
      else order.set(k, { enabled: m.enabled, index });
    });

    const list = await scanMods(modsDir(gamePath), { order });
    const folders = list.map((m) => m.folder);
    return {
      state,
      list,
      // 依赖表来自每个 .mod 里作者写的 require / load_after，传给 checkOrder 才能把顺序问题查出来
      issues: [...checkOrder(state.entries, folders, dependencyMapOf(list)), ...findUnlisted(state.entries, folders)],
      depProblems: checkDependencies(list),
    };
  })();

  scanAllInFlight.set(key, task);
  try {
    return await task;
  } finally {
    if (scanAllInFlight.get(key) === task) scanAllInFlight.delete(key);
  }
}

/* ---------- 诊断：采集事实 ---------- */

/** 剩余可用空间；拿不到就返回 null，界面上不显示这一项，而不是显示 0 GB */
async function freeBytesOf(path: string): Promise<number | null> {
  const info = await statfs(path).catch(() => null);
  if (!info) return null;
  return Number(info.bavail) * Number(info.bsize);
}

/* ---------- 模组总开关：打补丁 / 撤补丁 / 启动游戏 ---------- */

/** 找 dtkit-patch：DML 正式版把它放在 tools/ 下，早期解压方式可能在根目录 */
function findPatchTool(root: string): string | null {
  for (const rel of PATCH_TOOL_CANDIDATES) {
    const full = join(root, rel);
    if (existsSync(full)) return full;
  }
  return null;
}

interface GameRunningStatus {
  /** 这次查询本身是否可靠完成；tasklist 超时/起不来时为 false */
  ok: boolean;
  running: boolean;
}

let gameRunningProbe: Promise<GameRunningStatus> | null = null;

/**
 * 查 Darktide.exe 在不在跑。
 *
 * 用系统的 tasklist 而不是引入原生模块：这里只问「Darktide.exe 在不在」，
 * 装一个只读进程名的 C++ 依赖不值得。查询本身失败时返回 `{ ok: false }`，
 * 调用方（启动/切换补丁）沿用原来的保守策略按「没在跑」继续 ——
 * 真在跑的话后续步骤会失败并把错误带出来；状态轮询则不会因为一次查询失败就乱跳状态。
 * 同一时刻只允许一个 tasklist 在跑，避免点击检查与后台轮询撞在一起。
 */
function checkGameRunning(): Promise<GameRunningStatus> {
  if (gameRunningProbe) return gameRunningProbe;
  const task = new Promise<GameRunningStatus>((resolve) => {
    let settled = false;
    const finish = (status: GameRunningStatus): void => {
      if (settled) return;
      settled = true;
      resolve(status);
    };
    try {
      const child = spawn('tasklist', ['/FI', 'IMAGENAME eq Darktide.exe', '/NH'], { windowsHide: true });
      let out = '';
      const timer = setTimeout(() => {
        child.kill();
        finish({ ok: false, running: false });
      }, 5000);
      child.stdout?.on('data', (chunk) => {
        out += String(chunk);
      });
      child.on('error', () => {
        clearTimeout(timer);
        finish({ ok: false, running: false });
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        const hit = tasklistShowsGame(out);
        finish({ ok: code === 0 || hit, running: hit });
      });
    } catch {
      finish({ ok: false, running: false });
    }
  });
  gameRunningProbe = task;
  void task.finally(() => {
    if (gameRunningProbe === task) gameRunningProbe = null;
  });
  return task;
}

/**
 * 启动防重入。
 *
 * `Darktide.exe` 出现之前有两个空窗期：IPC 正在准备启动，以及交给 Steam / 启动器后
 * 进程还没起来。前者用 `launchInFlight` 互斥，后者用短冷却兜底，避免快速连点把
 * 同一个游戏拉两次（`tasklist` 在那个瞬间也还查不到进程）。
 */
const LAUNCH_COOLDOWN_MS = 12_000;
let launchInFlight = false;
let lastLaunchAt = 0;

async function gameRunning(): Promise<boolean> {
  return (await checkGameRunning()).running;
}

/**
 * 跑一次 dtkit-patch。
 *
 * 注意 stdin 设成 ignore：带参数时它不该交互，但万一某个版本弹了提示，
 * 子进程等输入会一直挂着，界面就永远显示「切换中…」。
 */
function runPatchTool(exe: string, args: string[], cwd: string, timeoutMs = 60000): Promise<{ ok: boolean; message: string }> {
  return new Promise((resolve) => {
    let settled = false;
    let output = '';
    const finish = (value: { ok: boolean; message: string }): void => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    try {
      const child = spawn(exe, args, { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      const timer = setTimeout(() => {
        child.kill();
        finish({ ok: false, message: '打补丁超时（60 秒），游戏可能在运行或磁盘被占用' });
      }, timeoutMs);
      const collect = (chunk: unknown): void => {
        output += String(chunk);
      };
      child.stdout?.on('data', collect);
      child.stderr?.on('data', collect);
      child.on('error', (err) => {
        clearTimeout(timer);
        finish({ ok: false, message: `跑不起 dtkit-patch：${err.message}` });
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        // 只留最后一行非空输出当说明，前面都是命令行工具的自言自语
        const lines = output
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean);
        const tail = lines[lines.length - 1] ?? '';
        if (code === 0) finish({ ok: true, message: tail });
        else finish({ ok: false, message: tail || `dtkit-patch 退出码 ${code ?? '未知'}` });
      });
    } catch (err) {
      finish({ ok: false, message: (err as Error).message });
    }
  });
}

async function countDir(dir: string): Promise<number> {
  const items = await readdir(dir, { withFileTypes: true }).catch(() => []);
  return items.filter((i) => i.isDirectory()).length;
}

/**
 * 限并发跑一批任务。
 *
 * 为什么要有：更新检查要按 modId 逐个问 N 网，装的模组多了就是几十个请求。
 * 全并发容易被限流（429），一个一个串行又慢得像卡住。3 个是实测下来既不被拒、
 * 又能在一两秒内问完几十个的档位。
 */
async function mapLimit<T>(items: T[], limit: number, worker: (item: T) => Promise<void>): Promise<void> {
  let cursor = 0;
  const lanes = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    for (;;) {
      const index = cursor++;
      if (index >= items.length) return;
      await worker(items[index]);
    }
  });
  await Promise.all(lanes);
}

/* ---------------- 模组封面图 ----------------
 * 列表左侧那块图标原本是统一的 🧩。N 网每个模组都有封面（picture_url），从 info.json 的
 * homepage 解析出 modId 就能问到，拿来当图标一眼就能认出是哪个模组。
 * 封面几乎不变，所以落盘缓存 30 天：拉一次之后每次启动都是秒开，不再花请求。
 */
function coverCacheFile(): string {
  return join(app.getPath('userData'), 'cover-cache.json');
}

interface CoverEntry {
  url: string | null;
  at: number;
}

const COVER_TTL_MS = 30 * 24 * 60 * 60 * 1000;
let coverCache: Map<string, CoverEntry> | null = null;
let coverCacheTimer: NodeJS.Timeout | null = null;

async function loadCoverCache(): Promise<Map<string, CoverEntry>> {
  if (coverCache) return coverCache;
  coverCache = new Map();
  const raw = await readTextFile(coverCacheFile());
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      for (const [key, value] of Object.entries(parsed)) {
        const entry = value as CoverEntry;
        if (entry && typeof entry === 'object' && typeof entry.at === 'number') {
          coverCache.set(key, { url: typeof entry.url === 'string' ? entry.url : null, at: entry.at });
        }
      }
    } catch {
      // 缓存坏了就当空，重新拉一遍，不挡列表
    }
  }
  return coverCache;
}

function scheduleCoverCacheSave(): void {
  if (coverCacheTimer) return;
  coverCacheTimer = setTimeout(() => {
    coverCacheTimer = null;
    const entries = Object.fromEntries(coverCache ?? []);
    void writeFileAtomic(coverCacheFile(), JSON.stringify(entries)).catch(() => {});
  }, 1000);
}

/** 更新检查那趟请求已经拿到封面了，顺手存下来，别让「加载图标」再问一次同一个接口 */
function rememberCover(modId: number, url: string | null): void {
  void loadCoverCache().then((cache) => {
    cache.set(String(modId), { url, at: Date.now() });
    scheduleCoverCacheSave();
  });
}

/* ---------------- 手动关联 N 网 ----------------
 * 装进来的模组有一半没有 info.json，或者信息里不写 homepage，更新检查与封面就都没依据。
 * 用户自己贴一次链接补上：存在 AppData 而不是 mods 目录，覆盖安装、清空 mods 都不会丢。
 * 优先级：手动关联 > .forge-source.json > info.json 里的 homepage。
 */
interface ModLink {
  modId: number;
  url: string;
  at: number;
  /** 由「装完自动搜一次」认领的，不是用户手填的。界面上标一下，方便他复核 */
  auto?: boolean;
}

/**
 * 「去挑」里的一行候选。
 *
 * 只带用户能用来分辨的信息：名字、作者、版本、下载量、更新时间。
 * usedBy 是这个编号已经绑在哪个目录上 —— 挑重了不拦，但得让人看见。
 */
export interface LinkCandidate {
  modId: number;
  name: string;
  author: string | null;
  /** N 网简介；点「关联」时直接写进详情缓存，省掉再按编号查一次 */
  summary: string | null;
  version: string | null;
  downloads: number;
  updatedAt: string | null;
  usedBy: string | null;
  /** N 网封面地址；搜索接口本来就带了这个字段，顺手给界面当 icon 用，不额外发请求 */
  pictureUrl: string | null;
}

function modLinksFile(): string {
  return join(app.getPath('userData'), 'mod-links.json');
}

/**
 * 上次全量检查更新的快照。
 *
 * 单独一个文件、不塞进 settings：它是「算出来的结果」而不是「用户的配置」，
 * 坏了就丢掉重算，不该连累设置项一起作废。
 */
function updateCacheFile(): string {
  return join(app.getPath('userData'), 'update-cache.json');
}

let modLinks: Map<string, ModLink> | null = null;

async function loadModLinks(): Promise<Map<string, ModLink>> {
  if (modLinks) return modLinks;
  modLinks = new Map();
  const raw = await readTextFile(modLinksFile());
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      for (const [folder, value] of Object.entries(parsed)) {
        // 只认合法目录名，手改坏的行直接丢掉，不让它污染扫盘结果
        if (!isSafeFolderName(folder)) continue;
        const entry = value as { modId?: unknown; at?: unknown; auto?: unknown };
        const id = typeof entry?.modId === 'number' ? entry.modId : Number(entry?.modId);
        if (!Number.isSafeInteger(id) || id <= 0) continue;
        modLinks.set(folder, {
          modId: id,
          // 存的地址一律重新拼，不吃手改文件时写进来的奇怪协议
          url: modPageUrl(id),
          at: typeof entry.at === 'number' ? entry.at : 0,
          auto: entry.auto === true ? true : undefined,
        });
      }
    } catch {
      // 文件坏了当没有，不影响扫盘
    }
  }
  return modLinks;
}

async function saveModLinks(): Promise<void> {
  const entries = Object.fromEntries(modLinks ?? []);
  await writeFileAtomic(modLinksFile(), JSON.stringify(entries, null, 2));
}

/** 这个目录有没有用户手动关联过（有就返回 modId） */
async function linkedModId(folder: string): Promise<number | null> {
  const links = await loadModLinks();
  return links.get(folder)?.modId ?? null;
}

/* ---------------- 待挑清单（搜到多条结果、等用户自己选的那些） ----------------
 * 这份清单以前只活在界面的内存里：一旦关掉弹窗（或者误点遮罩），就再也打不开了，
 * 想重新拿回这张表只能再点一次「补全 N 网链接」，白烧一轮配额。
 * 所以落到 userData：算出来就存，某个目录关联好了就划掉，重启后照样能接着挑。
 */
interface PendingPick {
  folder: string;
  total: number;
}

function pendingPicksFile(): string {
  return join(app.getPath('userData'), 'auto-link-picks.json');
}

async function readPendingPicks(): Promise<{ at: number; items: PendingPick[] }> {
  const raw = await readTextFile(pendingPicksFile());
  if (!raw) return { at: 0, items: [] };
  try {
    const parsed = JSON.parse(raw) as { at?: unknown; items?: unknown };
    const items: PendingPick[] = [];
    if (Array.isArray(parsed.items)) {
      for (const value of parsed.items) {
        const item = value as { folder?: unknown; total?: unknown };
        const folder = typeof item?.folder === 'string' ? item.folder.trim() : '';
        // 坏行只丢自己：目录名不合法、条数不是正整数的都不认
        if (!isSafeFolderName(folder)) continue;
        const total = Number(item?.total);
        if (!Number.isSafeInteger(total) || total <= 0) continue;
        items.push({ folder, total });
      }
    }
    return { at: typeof parsed.at === 'number' ? parsed.at : 0, items };
  } catch {
    return { at: 0, items: [] };
  }
}

/** 合并保存：新算出来的结论覆盖同名目录，已经关联好的目录顺手划掉 */
async function savePendingPicks(items: PendingPick[]): Promise<void> {
  const links = await loadModLinks();
  const merged = new Map<string, number>();
  for (const item of (await readPendingPicks()).items) {
    if (links.has(item.folder)) continue;
    merged.set(item.folder, item.total);
  }
  for (const item of items) {
    if (links.has(item.folder)) continue;
    merged.set(item.folder, item.total);
  }
  const payload = { at: Date.now(), items: [...merged.entries()].map(([folder, total]) => ({ folder, total })) };
  await writeFileAtomic(pendingPicksFile(), JSON.stringify(payload, null, 2));
}

async function removePendingPick(folder: string): Promise<void> {
  const { at, items } = await readPendingPicks();
  const left = items.filter((item) => item.folder !== folder);
  if (left.length === items.length) return;
  const payload = { at, items: left };
  await writeFileAtomic(pendingPicksFile(), JSON.stringify(payload, null, 2));
}

/* ---------------- 自动关联「无结果」记录 ----------------
 * 和待挑清单分开存：待挑是「搜到多条，等用户挑」，无结果是「搜过，确实没匹配到」。
 * 持久化后重启仍能把这些模组标成「N网无结果」，不会和「还没搜过」混在一起。
 */
function linkMissesFile(): string {
  return join(app.getPath('userData'), 'auto-link-misses.json');
}

async function readLinkMisses(): Promise<LinkMiss[]> {
  return parseLinkMisses(await readTextFile(linkMissesFile()));
}

async function saveLinkMisses(items: LinkMiss[]): Promise<void> {
  const payload = { at: Date.now(), items };
  await writeFileAtomic(linkMissesFile(), JSON.stringify(payload, null, 2));
}

/** 某目录已确定关联（手填 / 自动认领 / 挑完 / 解除）后，清掉它的无结果标记 */
async function removeLinkMiss(folder: string): Promise<void> {
  const key = folder.toLowerCase();
  const items = await readLinkMisses();
  const left = items.filter((item) => item.folder.toLowerCase() !== key);
  if (left.length === items.length) return;
  await saveLinkMisses(left);
}

/* ---------------- N 网详情（名字 / 作者 / 简介） ----------------
 * 「最后填的那个链接」就是这个模组信息的依据：用户手填的 > 装完自动认领的 >
 * info.json 里的 homepage > 安装来源记录。有链接就去问 N 网要名字/作者/简介，
 * 本地缺哪项补哪项（规则全在 core/netDetail.ts 的 mergeNetDetail 里，只有一份）。
 *
 * 缓存按「目录」存、带 modId：改过链接编号就变了，那条缓存直接作废，下次现查。
 * 详情变化很慢，TTL 30 天；首次扫描要为几十个模组各发一个请求，之后一个月零请求。
 */
function netMetaFile(): string {
  return join(app.getPath('userData'), 'nexus-meta.json');
}

let netMeta: Map<string, ModNetDetail> | null = null;
let netMetaTimer: NodeJS.Timeout | null = null;

async function loadNetMeta(): Promise<Map<string, ModNetDetail>> {
  if (netMeta) return netMeta;
  netMeta = new Map();
  const raw = await readTextFile(netMetaFile());
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      for (const [folder, value] of Object.entries(parsed)) {
        // 手改坏的行直接丢：目录名不合法、编号不是正整数都当没缓存
        if (!isSafeFolderName(folder)) continue;
        const o = value as Partial<ModNetDetail> | null;
        const modId = typeof o?.modId === 'number' ? o.modId : Number(o?.modId);
        if (!Number.isSafeInteger(modId) || modId <= 0) continue;
        const text = (v: unknown, max: number): string | null =>
          typeof v === 'string' && v.trim() ? v.slice(0, max) : null;
        netMeta.set(folder, {
          modId,
          name: text(o?.name, 120),
          author: text(o?.author, 120),
          summary: text(o?.summary, 2000),
          version: text(o?.version, 40),
          pictureUrl: text(o?.pictureUrl, 500),
          at: typeof o?.at === 'number' ? o.at : 0,
        });
      }
    } catch {
      // 坏了当没有，下次请求会重建
    }
  }
  return netMeta;
}

function scheduleNetMetaSave(): void {
  if (netMetaTimer) return;
  netMetaTimer = setTimeout(() => {
    netMetaTimer = null;
    const entries = Object.fromEntries(netMeta ?? []);
    void writeFileAtomic(netMetaFile(), JSON.stringify(entries, null, 2)).catch(() => {});
  }, 1000);
}

/**
 * 一批模组各自该用的 N 网编号。优先级与详情面板、更新检查完全一致：
 * 手动关联 > 安装来源记录 > info.json 里的 homepage。
 *
 * 并发读来源记录（而不是每个模组串行 await）：没有来源记录是常态，
 * 112 个模组串行读 112 次会白白等一轮事件循环；并发有上限，也不会打满句柄。
 */
async function modIdsFor(
  mods: readonly { folder: string; path: string; homepage: string | null }[],
  links: Map<string, ModLink>,
): Promise<Map<string, number | null>> {
  const ids = new Map<string, number | null>();
  const missing: typeof mods[number][] = [];
  for (const mod of mods) {
    const linked = links.get(mod.folder)?.modId;
    if (linked) ids.set(mod.folder, linked);
    else missing.push(mod);
  }
  await mapLimit(missing, 16, async (mod) => {
    const meta = await readSourceMeta(mod.path);
    ids.set(mod.folder, meta ? meta.modId : modIdFromHomepage(mod.homepage));
  });
  return ids;
}

/* ---------------- 装完自动认领 N 网编号 ----------------
 * 新拖进来的模组既没有 info.json 的 homepage，也没人填过编号。
 * 装完顺手按名字搜一次：只有一条结果就写进 mod-links.json，多条就留空让人自己挑
 * （认错了会把别人的包覆盖到这个目录上，属于数据损坏，宁可空着）。
 * 纯后台跑，失败只写日志，绝不影响安装本身的成败。
 */
export interface AutoLinkSummary {
  ok: boolean;
  message: string;
  linked: { folder: string; modId: number; name: string }[];
  ambiguous: { folder: string; total: number }[];
  /** 搜过但 N 网没有匹配结果：落盘持久化，界面用来标「N网无结果」 */
  noResult: LinkMiss[];
  /** 已有编号 / info.json 自带主页 / 搜不到 → 都算跳过 */
  skipped: number;
  failed: number;
}

async function autoLinkMissing(folders: string[] | null): Promise<AutoLinkSummary> {
  const empty = (message: string): AutoLinkSummary => ({
    ok: false, message, linked: [], ambiguous: [], noResult: [], skipped: 0, failed: 0,
  });

  const { gamePath, apiKey } = await loadSettings();
  if (!gamePath) return empty('还没有设置游戏目录');
  if (!apiKey) return empty('还没填 Nexus API Key，自动关联需要用它搜模组');

  const scan = await scanAll(gamePath);
  const links = await loadModLinks();
  let misses = await readLinkMisses();
  const wanted = folders && folders.length > 0
    ? new Set(folders.map((f) => f.toLowerCase()))
    : null;

  // dmf / base 是框架和游戏自带数据，不是用户装的模组：
  // 已安装页也不列它们，这里跟着跳过，免得白烧 N 网配额还弹一堆「搜到多条结果」
  const coreFolders = new Set(['dmf', 'base']);
  const targets = scan.list.filter(
    (m) => !coreFolders.has(m.folder.toLowerCase()) && (!wanted || wanted.has(m.folder.toLowerCase())),
  );
  const summary: AutoLinkSummary = {
    ok: true, message: '', linked: [], ambiguous: [], noResult: [], skipped: 0, failed: 0,
  };
  let changed = false;
  let missesChanged = false;
  const clearMiss = (folder: string): void => {
    const key = folder.toLowerCase();
    const left = misses.filter((item) => item.folder.toLowerCase() !== key);
    if (left.length === misses.length) return;
    misses = left;
    missesChanged = true;
  };
  // 全量补全顺手裁掉磁盘上已经没了的旧目录；部分补全只处理安装的那几个，别动别人
  if (!wanted) {
    const alive = new Set(
      scan.list
        .filter((m) => !coreFolders.has(m.folder.toLowerCase()))
        .map((m) => m.folder.toLowerCase()),
    );
    const left = misses.filter((item) => alive.has(item.folder.toLowerCase()));
    if (left.length !== misses.length) {
      misses = left;
      missesChanged = true;
    }
  }

  for (const mod of targets) {
    // 已经有编号（手填或之前自动认领过）就别覆盖用户的决定
    if (links.has(mod.folder) || (mod.homepage && modIdFromHomepage(mod.homepage))) {
      clearMiss(mod.folder);
      summary.skipped += 1;
      continue;
    }
    const keyword = toSearchQuery(searchNameFor(mod)).keyword;
    if (!keyword) {
      clearMiss(mod.folder);
      summary.skipped += 1;
      continue;
    }
    // 一次装 10 个也不会把配额打爆：命中 1 条才是常态，count 取小一点省流量
    let res = await nexusGraphql(buildModSearchQuery({ keyword, count: 5 }), apiKey);
    let usedKeyword = keyword;
    /**
     * 驼峰名先按原样搜，零结果再拆词重试一次（issue #2 第 2 条）。
     *
     * `InventoryInspect` 这种名字在 N 网上搜不到，拆成 `Inventory Inspect` 才有结果。
     * 只在「零结果」时才拆：反过来（先拆）会让本来一次命中的名字多绕一趟，
     * 也更容易搜出一堆同名结果，反而把自动关联变少。
     * 判定规则一个字都没放松：拆完仍然要「只有唯一命中」才写进 mod-links.json。
     */
    if (res.ok && totalCountOf(res.data) === 0) {
      /**
       * 备用关键词可能有多个（`FXlimiter` 既可能读成 `F Xlimiter` 也可能读成 `FX limiter`），
       * 按顺序试，第一个搜出结果的就用它；全都没有结果就跟以前一样当作零结果。
       */
      for (const fallback of camelFallbackKeywords(keyword)) {
        const retry = await nexusGraphql(buildModSearchQuery({ keyword: fallback, count: 5 }), apiKey);
        if (!retry.ok) continue;
        logInfo(`自动关联按驼峰拆词重搜 ${mod.folder}`, { from: keyword, to: fallback });
        res = retry;
        usedKeyword = fallback;
        if (totalCountOf(retry.data) > 0) break;
      }
    }
    if (!res.ok) {
      // 网络/接口失败不是「搜不到」：保留旧标记，也不新标无结果
      summary.failed += 1;
      logWarn(`自动关联失败 ${mod.folder}`, { keyword: usedKeyword, error: res.error ?? '未说明' });
      continue;
    }
    const nodes = parseModSearch(res.data).map((n) => ({ modId: n.id, name: n.name }));
    const decision = decideAutoLink(usedKeyword, totalCountOf(res.data), nodes);
    if (decision.link) {
      links.set(mod.folder, {
        modId: decision.link.modId,
        url: modPageUrl(decision.link.modId),
        at: Date.now(),
        auto: true,
      });
      clearMiss(mod.folder);
      changed = true;
      summary.linked.push({ folder: mod.folder, modId: decision.link.modId, name: decision.link.name });
      logInfo(`已自动关联 ${mod.folder} → #${decision.link.modId} ${decision.link.name}`, { keyword: usedKeyword });
    } else {
      if (decision.outcome === 'ambiguous') {
        clearMiss(mod.folder);
        summary.ambiguous.push({ folder: mod.folder, total: decision.total });
      } else {
        const miss: LinkMiss = { folder: mod.folder, keyword: usedKeyword, at: Date.now() };
        misses = mergeLinkMiss(misses, miss);
        missesChanged = true;
        summary.noResult.push(miss);
        summary.skipped += 1;
      }
      logInfo(`自动关联跳过 ${mod.folder}`, { keyword: usedKeyword, reason: decision.reason });
    }
  }

  if (changed) await saveModLinks();
  if (missesChanged) await saveLinkMisses(misses);
  // 这次确认「无结果」的目录如果还留在旧的待挑清单里，先划掉，免得两边冲突把它藏起来
  if (summary.noResult.length > 0) {
    const missKeys = new Set(summary.noResult.map((item) => item.folder.toLowerCase()));
    const pending = await readPendingPicks();
    const left = pending.items.filter((item) => !missKeys.has(item.folder.toLowerCase()));
    if (left.length !== pending.items.length) {
      await writeFileAtomic(pendingPicksFile(), JSON.stringify({ at: pending.at, items: left }, null, 2));
    }
  }
  // 点到具体目录名：只说「N 个模组搜到多条结果」，用户还得逐个翻找是哪个（issue #2 第 1 条）
  const ambigNames = summary.ambiguous.slice(0, 3).map((item) => item.folder).join('、');
  const missNames = summary.noResult.slice(0, 3).map((item) => item.folder).join('、');
  summary.message = summary.linked.length
    ? `自动关联了 ${summary.linked.length} 个模组`
    : summary.ambiguous.length
      ? `${summary.ambiguous.length} 个模组搜到多条结果，已留空等你挑：${ambigNames}${summary.ambiguous.length > 3 ? ' 等' : ''}`
      : summary.noResult.length
        ? `${summary.noResult.length} 个模组在 N 网搜不到结果，已标记为「N网无结果」：${missNames}${summary.noResult.length > 3 ? ' 等' : ''}`
        : '没有可自动关联的模组';
  // 落一份待挑清单：弹窗关掉、程序重启都还能接着挑（见 pendingPicksFile）
  await savePendingPicks(summary.ambiguous);
  return summary;
}

/** 自动关联完通知界面刷新一下（安装流程是后台跑完的，界面早刷过了） */
function broadcastAutoLinked(summary: AutoLinkSummary, scope: string): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed()) continue;
    win.webContents.send('modlinks:auto', { ...summary, scope });
  }
}

/* ---------------- 手动填写模组信息 ----------------
 * 没有 info.json 的模组连版本号都读不出来，更新检查只能回「版本未知」。
 * 让用户把名称 / 版本 / 作者 / 简介填一次，存在 AppData 里（mod-overrides.json），
 * 优先级高于 info.json 与 .mod 里的字面量，但不碰 folder、路径、文件数这些磁盘事实。
 */
function modOverridesFile(): string {
  return join(app.getPath('userData'), 'mod-overrides.json');
}

let modOverrides: Map<string, ModOverride> | null = null;

async function loadModOverrides(): Promise<Map<string, ModOverride>> {
  if (modOverrides) return modOverrides;
  modOverrides = new Map();
  const raw = await readTextFile(modOverridesFile());
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      for (const [folder, value] of Object.entries(parsed)) {
        if (!isSafeFolderName(folder)) continue;
        const override = normalizeOverride(value);
        if (!isEmptyOverride(override)) modOverrides.set(folder, override);
      }
    } catch {
      // 文件坏了当没有，扫盘照常
    }
  }
  return modOverrides;
}

async function saveModOverrides(): Promise<void> {
  const entries = Object.fromEntries(modOverrides ?? []);
  await writeFileAtomic(modOverridesFile(), JSON.stringify(entries, null, 2));
}

/**
 * 递归算一个目录占了多少。
 *
 * 深度封在 8 层：模组目录最多三四层，真有更深的说明里面有个畸形压缩包，
 * 继续往下钻只会把界面卡住，不如停下。算不准也只是显示的数字偏小，不影响删除。
 */
async function dirSize(dir: string, depth = 0): Promise<{ bytes: number; files: number }> {
  if (depth > 8) return { bytes: 0, files: 0 };
  const items = await readdir(dir, { withFileTypes: true }).catch(() => []);
  let bytes = 0;
  let files = 0;
  for (const item of items) {
    const full = join(dir, item.name);
    if (item.isDirectory()) {
      const sub = await dirSize(full, depth + 1);
      bytes += sub.bytes;
      files += sub.files;
    } else if (item.isFile()) {
      const info = await stat(full).catch(() => null);
      if (info) {
        bytes += info.size;
        files++;
      }
    }
  }
  return { bytes, files };
}

/**
 * 裁掉指向「已经不在磁盘上的模组」的本地缓存。
 *
 * 起因：用户在文件管理器里直接删掉 mods 下的目录（比在程序里卸载顺手），重启后
 * mod-overrides.json / nexus-meta.json / cover-cache.json 里那些条目还在。
 * 占用很小、也不影响使用，但它们是已经不存在的模组的痕迹，久了会让人怀疑程序记错了。
 *
 * 三条边界：
 * 1. mods 目录读不到或为空时**什么都不删** —— 拔了移动硬盘、改了游戏目录都可能读到空，
 *    这时候按「全都不存在」去裁，等于把用户手填的显示信息与缓存一次性清光。
 * 2. 只处理能确定归属的：overrides / nexus-meta 按目录名，cover-cache 按「还有谁在指向这个 modId」。
 * 3. 译文缓存按文本哈希存，反推不出属于哪个模组，动它只可能误删，不碰。
 */
async function pruneOrphanCaches(): Promise<{ overrides: number; meta: number; covers: number }> {
  const removed = { overrides: 0, meta: 0, covers: 0 };
  const { gamePath } = await loadSettings();
  if (!gamePath) return removed;

  const dir = modsDir(gamePath);
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const dirs = entries.filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name);
  if (dirs.length === 0) return removed;
  const alive = new Set(dirs.map((name) => name.toLowerCase()));

  const overrides = await loadModOverrides();
  for (const folder of [...overrides.keys()]) {
    if (alive.has(folder.toLowerCase())) continue;
    overrides.delete(folder);
    removed.overrides++;
  }
  if (removed.overrides > 0) await saveModOverrides().catch(() => {});

  const meta = await loadNetMeta();
  for (const folder of [...meta.keys()]) {
    if (alive.has(folder.toLowerCase())) continue;
    meta.delete(folder);
    removed.meta++;
  }
  if (removed.meta > 0) scheduleNetMetaSave();

  const covers = await loadCoverCache();
  if (covers.size > 0) {
    // 一个 modId 可能被多条来源指向：手填关联、安装记录、info.json 自带主页
    const used = new Set<string>();
    const links = new Map([...(await loadModLinks())].map(([key, value]) => [key.toLowerCase(), value]));
    await mapLimit(dirs, 16, async (folder) => {
      const link = links.get(folder.toLowerCase());
      if (link) used.add(String(link.modId));
      const full = join(dir, folder);
      const [source, info] = await Promise.all([readSourceMeta(full), readModInfo(full)]);
      if (source) used.add(String(source.modId));
      const fromHome = modIdFromHomepage(info.homepage);
      if (fromHome) used.add(String(fromHome));
    });
    for (const key of [...covers.keys()]) {
      if (used.has(key)) continue;
      covers.delete(key);
      removed.covers++;
    }
    if (removed.covers > 0) scheduleCoverCacheSave();
  }

  if (removed.overrides + removed.meta + removed.covers > 0) logInfo('清理孤儿缓存', removed);
  return removed;
}

/* ---------------- 缓存清理 ----------------
 * 用户按类型勾选要清的缓存；只动 core/cacheCleanup.ts 白名单里的固定缓存文件，
 * 每条路径都由 userData 根目录拼出来，渲染层只传类型 id，传不进任意路径。
 */
interface CacheStatsItem {
  id: CacheCleanupKind;
  bytes: number;
  files: number;
}

function cacheFullPaths(kind: CacheCleanupKind): string[] {
  if (kind === 'logs') return [];
  const base = app.getPath('userData');
  return cacheFileNames(kind).map((name) => join(base, name));
}

async function statCacheKind(kind: CacheCleanupKind): Promise<CacheStatsItem> {
  if (kind === 'logs') {
    const files = appLogger ? await appLogger.files() : [];
    return { id: kind, bytes: files.reduce((sum, file) => sum + file.bytes, 0), files: files.length };
  }
  let bytes = 0;
  let files = 0;
  for (const file of cacheFullPaths(kind)) {
    const info = await stat(file).catch(() => null);
    if (info?.isFile()) {
      bytes += info.size;
      files += 1;
    }
  }
  return { id: kind, bytes, files };
}

async function clearCacheKind(kind: CacheCleanupKind): Promise<{ files: number; bytes: number }> {
  if (kind === 'logs') {
    return appLogger ? appLogger.clearAll() : { files: 0, bytes: 0 };
  }
  if (kind === 'translation') {
    if (translateCacheTimer) {
      clearTimeout(translateCacheTimer);
      translateCacheTimer = null;
    }
    (await loadTranslateCache()).clear();
  } else if (kind === 'covers') {
    if (coverCacheTimer) {
      clearTimeout(coverCacheTimer);
      coverCacheTimer = null;
    }
    (await loadCoverCache()).clear();
  } else if (kind === 'nexusMeta') {
    if (netMetaTimer) {
      clearTimeout(netMetaTimer);
      netMetaTimer = null;
    }
    (await loadNetMeta()).clear();
  }
  // updates / autoLink 都是每次用到时从磁盘读，没有常驻内存要清
  let files = 0;
  let bytes = 0;
  for (const file of cacheFullPaths(kind)) {
    const info = await stat(file).catch(() => null);
    if (!info?.isFile()) continue;
    await rm(file, { force: true });
    files += 1;
    bytes += info.size;
  }
  return { files, bytes };
}

async function collectDiagnoseFacts(): Promise<{ facts: DiagnoseFacts; result: DiagnoseResult }> {
  const settings = await loadSettings();
  const gamePath = settings.gamePath ? settings.gamePath : null;
  const gamePathExists = Boolean(gamePath && existsSync(gamePath));
  const modsDirExists = Boolean(gamePath && existsSync(modsDir(gamePath)));

  // 环境探测和模组扫描互不依赖，并发跑省一段串行等待
  const [probe, scan] = await Promise.all([
    gamePath && gamePathExists ? probeGame(gamePath) : Promise.resolve(null),
    gamePath && gamePathExists && modsDirExists ? scanAll(gamePath) : Promise.resolve(null),
  ]);

  // 依赖体检（AML 的 require / load_after）已经不参与诊断了：作者写的是 AML 内部
  // 模块名，和 mods/ 下的目录名对不上，一屏全是假警报。诊断里那两个数字恒为 0。
  // base 是 DML 自带的资源目录（放 assets / 脚本），本来就没有 .mod 文件，
  // 和「用户以为装了模组、其实压缩包多套了一层文件夹」不是一回事，要排除掉，
  // 否则每台正常机器都会挂着一条黄提醒，这页就没人看了。
  const brokenFolders = (scan?.list ?? [])
    .filter((m) => !m.hasModFile && !isReservedFolder(m.folder))
    .map((m) => m.folder);
  const amlMods = (scan?.list ?? []).filter(
    (m) => m.requires.length > 0 || m.loadAfter.length > 0 || m.loadBefore.length > 0,
  ).length;
  const dmfMod = (scan?.list ?? []).find((m) => m.folder.toLowerCase() === 'dmf');
  // base / dmf 是 DML 自带的框架目录：不进加载顺序、也不需要启用。
  // 把它们算进「已安装 N 个模组，其中 M 个启用」，只装了框架的机器就会一直挂着
  // 一条「0 个启用」的黄提醒，还引导用户去加载顺序页「打开」它们——照做反而会让游戏起不来。
  const userMods = (scan?.list ?? []).filter((m) => !isReservedFolder(m.folder));

  // 社区规则：过时 / 互斥 / 缺必装 / 必装没排前面。这四项在依赖页有详情和按钮，
  // 诊断页只报个数，让用户知道「还有一类问题在别的页」。
  // 规则包是用户自己导入的，没导入时是一张空表，这一组自然全是 0。
  await loadRulesStore();
  const ruleSet = activeRules();
  const ruleFolders = (scan?.list ?? []).map((m) => m.folder);
  const ruleFound = ruleFindings(
    ruleSet,
    ruleFolders,
    (scan?.list ?? [])
      .filter((m) => m.orderIndex !== null)
      .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0))
      .map((m) => m.folder),
    (scan?.list ?? []).filter((m) => m.enabled).map((m) => m.folder),
  );

  const orderText = scan?.state.text ?? '';

  const facts: DiagnoseFacts = {
    appVersion: app.getVersion(),
    platform: process.platform,
    packaged: app.isPackaged,

    gamePath,
    gamePathExists,
    modsDirExists,
    hasDml: probe?.hasDml ?? false,
    hasDmf: probe?.hasDmf ?? false,
    hasToggleScript: probe?.hasToggleScript ?? false,
    hasBundlePatch: probe?.hasBundlePatch ?? false,
    probeMissing: probe?.missing ?? [],

    modCount: userMods.length,
    enabledCount: userMods.filter((m) => m.enabled).length,
    missingFolders: (scan?.issues ?? []).filter((i) => i.code === 'missing-folder').length,
    unlistedCount: (scan?.issues ?? []).filter((i) => i.code === 'unlisted-folder').length,
    brokenFolders,
    orderFileExists: Boolean(scan?.state.exists),
    orderEol: orderText.includes('\r\n') ? 'CRLF' : orderText ? 'LF' : '—',
    orderBytes: orderText ? Buffer.byteLength(orderText, 'utf8') : 0,
    depErrors: 0,
    depWarns: 0,
    amlMods,
    dmfEnabled: dmfMod ? dmfMod.enabled : null,
    dmfRegistered: (scan?.state.entries ?? []).some(
      (e) => e.kind === 'mod' && e.name.toLowerCase() === 'dmf',
    ),
    ruleVersion: ruleSet.version === '0' ? '' : ruleSet.version,
    rulesLoaded: ruleSet.version !== '0',
    ruleObsolete: ruleFound.obsolete.length,
    ruleConflicts: ruleFound.conflicts.length,
    ruleMissingRequired: ruleFound.missingRequired.length,
    ruleMandatoryNotFirst: ruleFound.mandatoryNotFirst.length,

    nexusKeySet: Boolean(settings.apiKey),
    accountName: settings.account?.name ?? null,
    accountPremium: settings.account ? settings.account.isPremium : null,
    // 「配好了」跟翻译页同一个判据：离线看模型在不在磁盘上，有道才看密钥
    translateConfigured:
      settings.translate.engine === 'offline'
        ? offlineStatus().state === 'ready'
        : Boolean(settings.translate.appKey && settings.translate.appSecret),
    translateEngine: settings.translate.engine,
    translateEnabled: settings.translate.enabled,

    logsDir: logsDir(),
    logsBytes: appLogger ? await appLogger.totalBytes() : 0,
    trashCount: await countDir(join(app.getPath('userData'), 'trash')),
    diskFreeBytes: await freeBytesOf(gamePath && gamePathExists ? gamePath : app.getPath('userData')),
  };

  return { facts, result: checkDiagnose(facts) };
}

function registerIpc(): void {
  ipcMain.handle('settings:get', async () => loadSettings());

  ipcMain.handle('settings:setGamePath', async (_e, gamePath: string, force?: boolean) => {
    if (typeof gamePath !== 'string' || gamePath.trim() === '') {
      return { ok: false, message: '路径不对' };
    }
    const probe = await probeGame(gamePath);
    if (!existsSync(modsDir(gamePath))) {
      logWarn('设置游戏目录失败：没有 mods 目录', { gamePath });
      return { ok: false, message: '这个目录下没有 mods 文件夹，确认选的是游戏根目录' };
    }
    // 目录里连 Darktide.exe / bundle 都没有，多半是选错了：先拦一下让用户确认。
    // 不直接保存 —— 选错的后果是打补丁、跑 toggle_darktide_mods.bat、启动游戏全报错，
    // 那时用户已经想不起是哪里错了。force 给特殊情况（非标准安装布局）留个后门。
    if (!force) {
      const looks = await looksLikeGameDir(gamePath);
      if (!looks.ok) {
        logWarn('设置游戏目录被拦下：不像暗潮的安装目录', { gamePath });
        return {
          ok: false,
          needsConfirm: true,
          message: '这个目录里没有 binaries/Darktide.exe，也没有 bundle，看着不像暗潮的安装目录',
          probe,
        };
      }
    }
    const current = await loadSettings();
    await saveSettings({ ...current, gamePath });
    logInfo('设置游戏目录', {
      gamePath,
      hasDml: probe.hasDml,
      hasDmf: probe.hasDmf,
      hasToggleScript: probe.hasToggleScript,
      hasBundlePatch: probe.hasBundlePatch,
    });
    return { ok: true, probe };
  });

  ipcMain.handle('app:pickGameDir', async () => {
    const result = await dialog.showOpenDialog({ properties: ['openDirectory'], title: '选择 Warhammer 40,000: DARKTIDE 游戏根目录' });
    return result.canceled ? null : result.filePaths[0];
  });

  ipcMain.handle('game:probe', async () => {
    const { gamePath } = await loadSettings();
    if (!gamePath) return null;
    return probeGame(gamePath);
  });

  /** 界面轮询用：当前 Darktide.exe 是否在运行。查询失败时 ok=false，界面保持上一次状态 */
  ipcMain.handle('game:running', async (): Promise<GameRunningStatus> => checkGameRunning());

  /**
   * 模组总开关：给 bundle 打补丁 / 撤补丁。
   *
   * 这只是「游戏启动时读不读 mods」的总闸，不动 mods 目录里任何东西 ——
   * 关掉之后模组文件还在，加载顺序也还在，下次打开就恢复。
   */
  ipcMain.handle('game:setMods', async (_e, enabled: boolean) => {
    const { gamePath } = await loadSettings();
    if (!gamePath) return { ok: false, message: '还没有设置游戏目录' };
    const target = Boolean(enabled);

    const before = await probeGame(gamePath);
    const tool = findPatchTool(gamePath);
    const plan = planModToggle({
      target,
      patched: before.hasBundlePatch,
      hasTool: Boolean(tool),
      hasToggleScript: before.hasToggleScript,
      running: await gameRunning(),
    });
    if (!plan.ok) {
      logWarn('切换模组总开关被拦下', { target, reason: plan.message });
      return { ok: false, message: plan.message, probe: before };
    }
    if (plan.action === 'none') {
      return { ok: true, unchanged: true, message: plan.message, probe: before };
    }

    const bundleDir = join(gamePath, 'bundle');
    const result = await runPatchTool(tool as string, dtkitPatchArgs(plan.action, bundleDir), gamePath);

    // 以磁盘为准再探一次：工具说成功但文件没变（被 Steam 校验抢回、权限不足）也算失败
    const after = await probeGame(gamePath);
    const changed = after.hasBundlePatch === target;
    logInfo('切换模组总开关', {
      action: plan.action,
      target,
      toolOk: result.ok,
      patchedAfter: after.hasBundlePatch,
      changed,
      output: result.message,
    });

    if (!result.ok) {
      return { ok: false, message: result.message || '打补丁失败', probe: after };
    }
    if (!changed) {
      return {
        ok: false,
        message: '工具跑完了，但 bundle 状态没变 —— 看下游戏目录是不是只读，或者 Steam 正在校验文件',
        probe: after,
      };
    }
    return { ok: true, probe: after, changed: true };
  });

  /**
   * 启动游戏。优先交给 Steam（云存档、成就、启动参数都由它管），
   * 拿不到 Steam 编号或者 Steam 没装时才直接跑 binaries/Darktide.exe。
   */
  ipcMain.handle('game:launch', async () => {
    if (launchInFlight) {
      return {
        ok: false,
        code: 'launching',
        launching: true,
        message: tm('正在启动游戏，请稍候再试', 'The game is already starting — please wait'),
      };
    }
    launchInFlight = true;
    try {
      const { gamePath, skipLauncher } = await loadSettings();
      if (!gamePath) return { ok: false, message: tm('还没有设置游戏目录', 'No game folder set yet') };

      const exe = join(gamePath, 'binaries', 'Darktide.exe');
      const probe = await probeGame(gamePath);
      if (await gameRunning()) {
        return {
          ok: false,
          code: 'running',
          running: true,
          message: tm('游戏已经在运行了，先完全退出再重新启动', 'The game is already running — fully exit it before launching again'),
          probe,
        };
      }
      // 刚发起过启动但进程还没出现：宁可让用户等两秒，也不要重复拉起第二份
      if (Date.now() - lastLaunchAt < LAUNCH_COOLDOWN_MS) {
        return {
          ok: false,
          code: 'launching',
          launching: true,
          message: tm('刚刚已经发起启动，请等游戏窗口出现，不要重复点击', 'Launch was just requested — wait for the game window instead of clicking again'),
          probe,
        };
      }
      if (!existsSync(exe)) {
        return {
          ok: false,
          message: tm(
            '找不到 binaries/Darktide.exe，确认游戏目录选的是根目录',
            'binaries/Darktide.exe not found — make sure the game folder is the install root',
          ),
          probe,
        };
      }

      /*
       * 没勾「跳过启动器」时只走两条路：Steam 启动链接，或官方 launcher/Launcher.exe。
       * 绝不退回无参数直启 Darktide.exe —— 那等于偷偷跳过启动器，参数不对还会登录后端报错。
       */
      const appIdText = await readFile(join(gamePath, 'binaries', 'steam_appid.txt'), 'utf8').catch(() => null);
      const appId = parseSteamAppId(appIdText);
      const plan = planGameLaunch({ skipLauncher, appId });

      if (plan === 'direct-exe') {
        const binariesDir = join(gamePath, 'binaries');
        try {
          const child = spawn(exe, SKIP_LAUNCHER_ARGS, { cwd: binariesDir, detached: true, stdio: 'ignore' });
          // spawn 失败不抛异常，走 error 事件；界面上这时已经提示「已启动」，只能记日志留线索
          child.on('error', (err) => logWarn('直启 Darktide.exe 失败', { message: err.message }));
          child.unref();
          lastLaunchAt = Date.now();
          logInfo('启动游戏（跳过启动器）', { exe, argCount: SKIP_LAUNCHER_ARGS.length, patched: probe.hasBundlePatch });
          return { ok: true, via: 'exe', skippedLauncher: true, probe };
        } catch (err) {
          logWarn('跳过启动器失败，改用官方启动路径', { message: (err as Error).message });
        }
      }

      if (appId) {
        try {
          await shell.openExternal(steamLaunchUrl(appId));
          lastLaunchAt = Date.now();
          logInfo('启动游戏（Steam）', { appId, patched: probe.hasBundlePatch });
          return { ok: true, via: 'steam', appId, skippedLauncher: false, probe };
        } catch (err) {
          logWarn('Steam 启动失败，改用官方启动器', { message: (err as Error).message });
        }
      }

      const launcherExe = join(gamePath, 'launcher', 'Launcher.exe');
      if (existsSync(launcherExe)) {
        try {
          const child = spawn(launcherExe, [], { cwd: dirname(launcherExe), detached: true, stdio: 'ignore' });
          child.on('error', (err) => logWarn('启动官方启动器失败', { message: err.message }));
          child.unref();
          lastLaunchAt = Date.now();
          logInfo('启动游戏（官方启动器）', { exe: launcherExe, patched: probe.hasBundlePatch });
          return { ok: true, via: 'exe', skippedLauncher: false, probe };
        } catch (err) {
          logWarn('启动官方启动器失败', { message: (err as Error).message });
        }
      }

      return {
        ok: false,
        message: tm(
          '找不到 launcher/Launcher.exe，也没法通过 Steam 启动，稍后重试或取消勾选「跳过启动器」',
          'launcher/Launcher.exe not found and Steam could not start the game. Try again later or uncheck “Skip launcher”.',
        ),
        probe,
      };
    } finally {
      launchInFlight = false;
    }
  });

  /** 选一张本地图片当背景：缩到 2000px 宽存成 jpg，再转 data URI 给渲染层 */
  ipcMain.handle('app:pickBackdrop', async () => {
    const picked = await dialog.showOpenDialog({
      properties: ['openFile'],
      title: '选一张图片当背景',
      filters: [{ name: '图片', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp'] }],
    });
    if (picked.canceled || !picked.filePaths[0]) return { ok: false, message: '没有选择图片' };
    const img = nativeImage.createFromPath(picked.filePaths[0]);
    if (img.isEmpty()) return { ok: false, message: '这张图读不出来，换一张试试（支持 jpg / png / webp / bmp）' };
    const { width } = img.getSize();
    const scaled = width > 2000 ? img.resize({ width: 2000, quality: 'good' }) : img;
    const jpg = scaled.toJPEG(80);
    await writeFile(backdropFile(), jpg);
    return { ok: true, dataUrl: `data:image/jpeg;base64,${jpg.toString('base64')}` };
  });

  /** 启动时把上次存的背景图读回来；没有就返回 ok:false，界面退回纯色底 */
  ipcMain.handle('app:getBackdrop', async () => {
    const buf = await readFile(backdropFile()).catch(() => null);
    if (!buf) return { ok: false };
    return { ok: true, dataUrl: `data:image/jpeg;base64,${buf.toString('base64')}` };
  });

  ipcMain.handle('mods:scan', async () => {
    const { gamePath } = await loadSettings();
    if (!gamePath) return { ok: false, message: '还没有设置游戏目录' };

    const started = Date.now();
    const scan = await scanAll(gamePath);
    // 手动关联的地址盖掉 info.json 里的 homepage：渲染层的封面与「N 网页面」按钮都读这一份
    const links = await loadModLinks();
    const overrides = await loadModOverrides();
    const cache = await loadNetMeta();
    // 手填的名称 / 版本 / 作者 / 简介同样在这一层合并，overridden 告诉界面哪些是用户填的
    const mergedMods = scan.list.map((mod) => {
      const link = links.get(mod.folder);
      const withLink = link ? { ...mod, homepage: link.url } : mod;
      return applyOverride(withLink, overrides.get(mod.folder));
    });
    // 详情缓存有就直接补上（零网络）：首次启动列表里的简介不会先空一下再跳出来
    const ids = await modIdsFor(mergedMods, links);
    const mods: InstalledMod[] = mergedMods.map((merged) =>
      mergeNetDetail(merged, ids.get(merged.folder) ? cache.get(merged.folder) : null),
    );
    logInfo('扫描 mods', { mods: mods.length, depProblems: scan.depProblems.length, ms: Date.now() - started });
    return {
      ok: true,
      mods,
      issues: scan.issues,
      depProblems: scan.depProblems,
      orderExists: scan.state.exists,
    };
  });

  /**
   * 补齐 N 网详情：扫一遍 mods，按「最后填的那个链接」问 N 网要名字 / 作者 / 简介。
   *
   * 为什么单独开一个 IPC 而不是塞进 mods:scan：扫描要快（几十毫秒），而这里第一次
   * 要为每个有链接的模组发一个请求；分开之后界面可以先出列表，详情随后铺上去。
   * 走 nexus-meta.json 缓存，命中的不发请求；返回的只有新查到的，界面合并即可。
   */
  ipcMain.handle('mods:netDetails', async (event) => {
    const { gamePath, apiKey } = await loadSettings();
    if (!gamePath) return { ok: false, message: '还没有设置游戏目录', details: {} };

    const scan = await scanAll(gamePath);
    const links = await loadModLinks();
    const overrides = await loadModOverrides();
    const cache = await loadNetMeta();

    /** 目录 → 编号；同一编号多个目录只问一次 */
    const withLinks = scan.list.map((mod) => ({
      ...mod,
      homepage: links.get(mod.folder)?.url ?? mod.homepage,
    }));
    const ids = await modIdsFor(withLinks, links);
    const wanted: { folder: string; modId: number }[] = [];
    for (const mod of withLinks) {
      const modId = ids.get(mod.folder);
      if (!modId) continue;
      wanted.push({ folder: mod.folder, modId });
    }
    if (wanted.length === 0) {
      return { ok: true, details: {}, asked: 0, failed: 0, message: '这些模组都还没有 N 网链接，详情里贴一个就能查到' };
    }

    // 命中缓存的直接给出去（编号对得上才算命中）
    const details: Record<string, ModNetDetail> = {};
    const need = new Map<number, string[]>();
    for (const { folder, modId } of wanted) {
      const hit = cache.get(folder);
      if (netDetailUsable(hit, modId)) {
        details[folder] = hit;
        continue;
      }
      const list = need.get(modId) ?? [];
      list.push(folder);
      need.set(modId, list);
    }

    if (need.size === 0) return { ok: true, details, asked: 0, failed: 0 };
    if (!apiKey) {
      return { ok: true, details, asked: 0, failed: 0, message: '没填 Nexus API Key，暂时只能用本地 info.json 的信息' };
    }

    let failed = 0;
    let done = 0;
    const total = need.size;
    await mapLimit([...need.keys()], 3, async (modId) => {
      const result = await nexusRequest<unknown>(`/games/${DARKTIDE_GAME}/mods/${modId}.json`, apiKey);
      done++;
      if (!result.ok) {
        // 网络失败不写缓存（下次再试），但也不算「这个模组没有信息」
        failed++;
        if (!event.sender.isDestroyed()) {
          event.sender.send('netDetails:progress', { done, total, modId });
        }
        return;
      }
      const mod = parseModList([result.data])[0];
      if (!mod) {
        failed++;
        return;
      }
      const detail = netDetailFromNexus(mod);
      for (const folder of need.get(modId) ?? []) {
        cache.set(folder, detail);
        details[folder] = detail;
      }
      // 更新检查那趟与本趟用的是同一个接口，顺手把封面也记下，省一次请求
      rememberCover(modId, detail.pictureUrl);
      if (!event.sender.isDestroyed()) {
        event.sender.send('netDetails:progress', { done, total, modId });
      }
    });
    if (done > 0) scheduleNetMetaSave();

    logInfo('补齐 N 网详情', { mods: wanted.length, requests: total, failed });
    return { ok: true, details, asked: total, failed, overrides: overrides.size };
  });

  /** 一次性把整份缓存交出去：详情面板要显示「简介来自哪个编号」用它 */
  ipcMain.handle('mods:netMeta', async () => {
    const cache = await loadNetMeta();
    return { ok: true, details: Object.fromEntries(cache) };
  });

  /** 读全部手动关联：详情面板要显示「当前关联到哪个编号」；顺带返回仍有效的「N网无结果」标记 */
  ipcMain.handle('links:read', async () => {
    const links = await loadModLinks();
    const { gamePath } = await loadSettings();
    let noResults: LinkMiss[] = [];
    if (gamePath) {
      const dir = modsDir(gamePath);
      const pending = new Set((await readPendingPicks()).items.map((item) => item.folder.toLowerCase()));
      const linked = new Set([...links.keys()].map((folder) => folder.toLowerCase()));
      const misses = await readLinkMisses();
      const existingFolders = new Set(
        (await readdir(dir).catch(() => [] as string[])).map((name) => name.toLowerCase()),
      );
      noResults = misses.filter((item) => {
        const key = item.folder.toLowerCase();
        return !linked.has(key) && !pending.has(key) && existingFolders.has(key);
      });
    }
    return { ok: true, links: Object.fromEntries(links), noResults };
  });

  /**
   * 关联 / 修改 / 解除。入参是用户原样输入的链接或编号，这里校验后只落规范地址。
   * 传空字符串表示解除关联（退回 info.json 里的 homepage，没有就彻底没链接）。
   *
   * seed 是「去挑」里选中那条候选自带的搜索数据（name / author / summary / version / pictureUrl）：
   * 搜索时已经拿到，写关联时直接作为详情与封面缓存的种子，后续刷新不再按编号重查接口。
   * 手填编号没有 seed，仍按旧逻辑清掉旧缓存、由下一次刷新补查。
   */
  ipcMain.handle('links:set', async (_e, folder: string, input: string, seed?: unknown) => {
    const { gamePath } = await loadSettings();
    if (!gamePath) return { ok: false, message: '还没有设置游戏目录' };
    const safe = typeof folder === 'string' ? folder.trim() : '';
    if (!isSafeFolderName(safe)) return { ok: false, message: '模组目录名不合法' };
    const dir = modsDir(gamePath);
    if (!existsSync(join(dir, safe))) return { ok: false, message: `找不到 mods/${safe}，刷新一下列表` };

    const links = await loadModLinks();
    const raw = typeof input === 'string' ? input.trim() : '';
    if (!raw) {
      links.delete(safe);
      await saveModLinks();
      // 解除关联后退回「未关联」；旧的「N网无结果」结论也不再适用
      await removeLinkMiss(safe);
      // 链接没了，之前按旧链接缓存的详情也就不作数了
      const cache = await loadNetMeta();
      if (cache.delete(safe)) scheduleNetMetaSave();
      logInfo('解除 N 网关联', { folder: safe });
      return { ok: true, cleared: true };
    }

    const modId = parseModIdInput(raw);
    if (!modId) {
      return {
        ok: false,
        message: '认不出这个地址。贴暗潮模组页的链接，或者只填编号（模组页地址末尾那个数字）',
      };
    }
    // 同一个编号绑到两个目录很可能是贴错了，但同源的不同版本目录也真实存在，所以只提示不拦
    const dup = [...links.entries()].find(([other, link]) => other !== safe && link.modId === modId);
    links.set(safe, { modId, url: modPageUrl(modId), at: Date.now() });
    await saveModLinks();
    // 这个目录已经定了：待挑清单和无结果标记都不该再占着
    await removePendingPick(safe);
    await removeLinkMiss(safe);
    // 「最后填的这个链接」说了算：旧链接缓存出来的名字/简介立刻作废
    const cache = await loadNetMeta();
    const seeded = netDetailFromCandidate(seed, modId);
    if (seeded) {
      // 候选数据已经带齐详情与封面：直接种进两份缓存，刷新时的详情补全与封面加载都命中缓存、零请求
      cache.set(safe, seeded);
      scheduleNetMetaSave();
      const covers = await loadCoverCache();
      covers.set(String(modId), { url: seeded.pictureUrl, at: seeded.at });
      scheduleCoverCacheSave();
    } else if (cache.delete(safe)) {
      // 手填编号 / 解除关联没有候选数据：下一次刷新再看要不要重查
      scheduleNetMetaSave();
    }
    logInfo('关联 N 网', { folder: safe, modId, seeded: Boolean(seeded) });
    return { ok: true, modId, url: modPageUrl(modId), duplicateOf: dup ? dup[0] : null };
  });

  /**
   * 保存手填的模组信息。合并语义，不是整条替换：
   * - 传字符串：设置该字段
   * - 传空串或 null：删掉该字段的覆盖，回到作者写的原值
   * - 不传：这个字段保持原样（用户没动它，就不该被记成"手填"）
   */
  ipcMain.handle('overrides:set', async (_e, folder: string, patch: unknown) => {
    const { gamePath } = await loadSettings();
    if (!gamePath) return { ok: false, message: '还没有设置游戏目录' };
    const safe = typeof folder === 'string' ? folder.trim() : '';
    if (!isSafeFolderName(safe)) return { ok: false, message: '模组目录名不合法' };
    if (!existsSync(join(modsDir(gamePath), safe))) return { ok: false, message: `找不到 mods/${safe}，刷新一下列表` };
    if (!patch || typeof patch !== 'object') return { ok: false, message: '没有要保存的内容' };

    const incoming = patch as Record<string, unknown>;
    const map = await loadModOverrides();
    const current: ModOverride = { ...(map.get(safe) ?? {}) };
    let touched = 0;
    for (const field of OVERRIDE_FIELDS) {
      if (!(field in incoming)) continue;
      const value = incoming[field];
      touched++;
      if (value === null || (typeof value === 'string' && value.trim() === '')) {
        delete current[field];
        continue;
      }
      if (typeof value !== 'string') continue;
      // 复用核心的清洗与限长，界面传什么进来都按同一套规则落盘
      const cleaned = normalizeOverride({ [field]: value })[field];
      if (cleaned) current[field] = cleaned;
    }
    if (touched === 0) return { ok: false, message: '没有要保存的内容' };

    if (isEmptyOverride(current)) {
      map.delete(safe);
      await saveModOverrides();
      logInfo('清除手填信息', { folder: safe });
      return { ok: true, cleared: true, override: {} };
    }
    map.set(safe, current);
    await saveModOverrides();
    logInfo('保存手填信息', { folder: safe, fields: Object.keys(current) });
    return { ok: true, override: current };
  });

  ipcMain.handle('order:read', async () => {
    const { gamePath } = await loadSettings();
    if (!gamePath) return null;
    const state = await readOrderState(gamePath);
    return { text: state.text, entries: state.entries.map((e) => ({ line: e.line, kind: e.kind, name: e.name, enabled: e.enabled, raw: e.raw })) };
  });

  /** 所有写顺序文件的操作走同一条路径：读最新文本 → 纯函数改 → 原子写 + 备份 */
  const applyEdit = async (fn: (text: string) => { text: string; changed: boolean; reason?: string }) => {
    const { gamePath } = await loadSettings();
    if (!gamePath) return { ok: false, message: '还没有设置游戏目录' };

    const file = orderFile(gamePath);
    const current = (await readTextFile(file)) ?? '';
    // 写之前的这一步不能省：core 里的 setEnabled / dedupe / append 都会重新解析文本，
    // 没有目录表它们会把 `-- 名字` 当注释，用户点「启用」会什么也没发生
    setKnownFolders(await modFolderNames(gamePath));
    const result = fn(current);
    if (!result.changed) return { ok: false, message: result.reason ?? '内容没有变化' };

    const { backupPath } = await writeFileAtomic(file, result.text);
    return { ok: true, backupPath };
  };

  /** 顺序文件的每次改动都记一笔：用户说「顺序自己变了」时，这对日志能直接对上 */
  const editOrder = async (
    action: string,
    fn: (text: string) => { text: string; changed: boolean; reason?: string },
    meta?: Record<string, unknown>,
  ) => {
    const result = await applyEdit(fn);
    if (result.ok) logInfo(`顺序文件：${action}`, { ...meta, backup: result.backupPath ?? null });
    else logWarn(`顺序文件：${action} 没有改动`, { ...meta, reason: result.message });
    return result;
  };

  /** 日志里的动作名，和排序动作一一对应 */
  const POSITION_LABEL: Record<MovePosition, string> = { before: '上方', after: '下方', start: '最前', end: '最后' };

  /**
   * 统一的「改顺序」落地：读文本 → moveMods 算新序列 → reorderMods 写回。
   * 返回里带上新顺序和实际搬动的条目，渲染层据此做「新位置高亮」。
   *
   * 注意「没动」不算失败：目标就在原位、目标在移动组里这些情况只是不需要写盘，
   * 渲染层应该静默处理，而不是弹一条红字。
   */
  const moveGroup = async (
    action: string,
    ids: string[],
    targetId: string | null,
    position: MovePosition,
  ) => {
    const box: { move?: ReturnType<typeof moveMods> } = {};
    const result = await editOrder(
      action,
      (text) => {
        const names = parseLoadOrder(text)
          .filter((e) => e.kind === 'mod')
          .map((e) => e.name);
        const move = moveMods(names, ids, targetId, position);
        box.move = move;
        if (!move.changed) return { text, changed: false, reason: move.reason };
        return reorderMods(text, move.order);
      },
      { count: ids.length, target: targetId, position },
    );

    const move = box.move;
    if (!move?.changed) return { ok: true, changed: false, message: move?.reason, order: move?.order ?? [] };
    if (!result.ok) return { ...result, changed: false };
    return { ...result, changed: true, moved: move.moved, order: move.order };
  };

  ipcMain.handle('order:setEnabled', async (_e, name: string, enabled: boolean) =>
    editOrder(enabled ? '启用' : '禁用', (text) => setEnabled(text, name, enabled), { name }));

  /**
   * 批量启停：已安装页勾选若干模组后一次生效。
   * 读一次文件、写一次盘、留一份备份，而不是按个数重复十来遍。
   */
  ipcMain.handle('order:setMany', async (_e, names: string[], enabled: boolean) => {
    if (!Array.isArray(names) || names.length === 0) return { ok: false, message: '没有选中的模组' };
    // 目录名来自渲染层，一律过白名单；不合法的直接丢掉而不是整批失败
    const safe = [...new Set(names.filter((n): n is string => typeof n === 'string' && isSafeFolderName(n)))];
    if (safe.length === 0) return { ok: false, message: '选中的目录名都不合法' };

    const box: { value?: ReturnType<typeof setEnabledMany> } = {};
    const result = await editOrder(
      enabled ? '批量启用' : '批量禁用',
      (text) => {
        box.value = setEnabledMany(text, safe, enabled);
        return box.value;
      },
      { count: safe.length, enabled },
    );

    const detail = box.value;
    return {
      ...result,
      changedNames: detail?.changedNames ?? [],
      missing: detail?.missing ?? [],
    };
  });

  ipcMain.handle('order:move', async (_e, name: string, target: number) => {
    // dmf / base 不该在顺序文件里，任何挪动都是在维护一个违规状态
    if (isReservedFolder(String(name))) {
      return { ok: false, message: `${name} 不该出现在加载顺序里，先把它删掉` };
    }
    return editOrder('移动', (text) => moveMod(text, name, target), { name, target });
  });

  /**
   * 拖动排序：一次可能带着多个模组，整组挪到 beforeName 之前（null = 末尾）。
   * 用「挪到谁前面」而不是「插入到第几号位」，是因为索引在渲染层和多选组里
   * 很容易算错一位，而名字是稳定的。
   *
   * 这里和 order:moveGroup 走的是同一个 moveMods：拖拽、置顶置底、移到某行上下方，
   * 算法只有一份，结果才可预测。
   */
  ipcMain.handle('order:moveMany', async (_e, names: string[], beforeName: string | null) => {
    if (!Array.isArray(names) || names.length === 0) return { ok: false, message: '没有要移动的模组' };
    const safe = [...new Set(names.filter((n): n is string => typeof n === 'string' && isSafeFolderName(n)))];
    if (safe.length === 0) return { ok: false, message: '选中的目录名都不合法' };

    // 目标不合法时必须报错，不能退化成「挪到末尾」—— 那是一次静默的数据破坏
    if (beforeName !== null && beforeName !== undefined) {
      if (typeof beforeName !== 'string' || !isSafeFolderName(beforeName)) {
        return { ok: false, message: '目标位置不合法' };
      }
    }
    const before = beforeName ?? null;

    // 拖动属于改顺序文件，dmf / base 一律不许参与：它们在文件里本身就是违规状态
    const reservedMoved = safe.filter((n) => isReservedFolder(n));
    if (reservedMoved.length > 0) {
      return { ok: false, message: `${reservedMoved.join('、')} 不该出现在加载顺序里，先把它删掉` };
    }

    return moveGroup('拖动排序', safe, before, before ? 'before' : 'end');
  });

  /**
   * 排序的唯一入口：把一组模组挪到 targetId 的上方 / 下方 / 最前 / 最后。
   *
   * 渲染层所有排序动作（拖拽、行菜单、指定位置弹窗、↑↓、撤销）最后都落到这里，
   * 因此「算法只有一份」是结构上保证的，不靠调用方自觉。
   */
  ipcMain.handle('order:moveGroup', async (_e, ids: string[], targetId: string | null, position: unknown) => {
    if (!Array.isArray(ids) || ids.length === 0) return { ok: false, message: '没有要移动的模组' };
    const safe = [...new Set(ids.filter((n): n is string => typeof n === 'string' && isSafeFolderName(n)))];
    if (safe.length === 0) return { ok: false, message: '选中的目录名都不合法' };
    if (!isMovePosition(position)) return { ok: false, message: '不认识的移动位置' };

    const target = typeof targetId === 'string' && isSafeFolderName(targetId) ? targetId : null;
    if ((position === 'before' || position === 'after') && !target) {
      return { ok: false, message: '目标位置不合法' };
    }

    const reserved = [...safe, ...(target ? [target] : [])].filter((n) => isReservedFolder(n));
    if (reserved.length > 0) {
      return { ok: false, message: `${[...new Set(reserved)].join('、')} 不该出现在加载顺序里，先把它删掉` };
    }

    return moveGroup(`排序（${POSITION_LABEL[position]}）`, safe, target, position);
  });

  /**
   * 按给定顺序整份写回：撤销上一次移动、恢复打开页面时的原始顺序都用它。
   * 只是把名字序列重排，注释 / 空行 / 禁用前缀都原地不动（reorderMods 保证）。
   */
  ipcMain.handle('order:applyOrder', async (_e, ids: string[]) => {
    if (!Array.isArray(ids) || ids.length === 0) return { ok: false, message: '没有要恢复的顺序' };
    const safe = ids.filter((n): n is string => typeof n === 'string' && isSafeFolderName(n));
    if (safe.length !== ids.length) return { ok: false, message: '顺序里有不合法的目录名' };
    return editOrder('恢复顺序', (text) => reorderMods(text, safe), { count: safe.length });
  });

  /**
   * 自动排序：按 .mod 里声明的 require / load_after / load_before 算一个满足约束的顺序。
   * dryRun 只算不写 —— 动之前用户得先看到「谁要挪到哪」，三十个模组一把梭没人敢按。
   */
  ipcMain.handle('order:autoSort', async (_e, dryRun: boolean) => {
    const { gamePath } = await loadSettings();
    if (!gamePath) return { ok: false, message: '还没有设置游戏目录' };

    const file = orderFile(gamePath);
    const current = (await readTextFile(file)) ?? '';
    const names = parseLoadOrder(current).filter((e) => e.kind === 'mod').map((e) => e.name);
    if (names.length === 0) return { ok: false, message: '顺序文件里还没有模组' };

    const scan = await scanAll(gamePath);
    const nodes = scan.list.map((m) => ({
      name: m.folder,
      requires: m.requires,
      loadAfter: m.loadAfter,
      loadBefore: m.loadBefore,
    }));

    // 社区规则表也参与排序：.mod 里没写的先后（谁必须在谁前面）由它补，
    // 必装那批（含 dmf）直接钉在最前面 —— 它们的顺序是硬规定，不该让算法去猜。
    // 用户没导入规则包时这里是一张空表：排序照 .mod 自己声明的约束走，只是少了社区那层。
    await loadRulesStore();
    const rules = activeRules();
    const folders = scan.list.map((m) => m.folder);
    const plan = autoSortMods(names, nodes, orderPairs(rules), mandatoryHead(rules, folders));
    const stats = {
      constraints: plan.constraints,
      ruleConstraints: plan.ruleConstraints ?? 0,
      pinned: plan.pinned ?? [],
      declared: plan.declared,
      declarers: plan.declarers,
      // 前端拿它决定要不要在结果面板上提示「这次没用到社区规则」
      rulesLoaded: rules.version !== '0',
      rulesVersion: rules.version === '0' ? '' : rules.version,
    };

    if (!plan.ok) {
      logWarn('自动排序没有执行', { cycles: plan.cycles.length, reason: plan.reason });
      return { ok: false, message: plan.reason, cycles: plan.cycles, missing: plan.missing, missingBy: plan.missingBy, ...stats };
    }
    if (plan.moved.length === 0) {
      return {
        ok: true,
        changed: false,
        message: plan.reason,
        moves: [],
        missing: plan.missing,
        missingBy: plan.missingBy,
        ...stats,
      };
    }
    if (dryRun) {
      return {
        ok: true,
        changed: true,
        moves: plan.moved,
        order: plan.order,
        missing: plan.missing,
        missingBy: plan.missingBy,
        ...stats,
      };
    }

    // 落地时按名字重新匹配一遍最新文本，不怕这中间文件被别处改过
    const result = await editOrder('自动排序', (text) => reorderMods(text, plan.order), { moved: plan.moved.length });
    return { ...result, moves: plan.moved, missing: plan.missing, missingBy: plan.missingBy, ...stats };
  });

  ipcMain.handle('order:disableAll', async () => editOrder('全部禁用', (text) => disableAll(text)));

  /**
   * 社区规则检查：过时模组 / 互斥冲突 / 缺必装 / 必须排最前的没排前面。
   *
   * 规则包由用户自己导入（设置 → 账号 → 社区规则包），程序不内嵌、不随包分发。
   * 没导入时返回 rulesLoaded: false 和一堆空结果，界面据此显示「去导入」的入口，
   * 而不是整块消失让用户以为没这个功能。
   */
  ipcMain.handle('rules:findings', async () => {
    const { gamePath } = await loadSettings();
    await loadRulesStore();
    const rules = activeRules();
    const loaded = rules.version !== '0';
    const emptyFindings = {
      obsolete: [] as string[],
      mandatoryNotFirst: [] as string[],
      missingRequired: [] as { required: string; url: string; usedBy: string[] }[],
      conflicts: [] as { a: string; b: string; text: string }[],
      mandatoryHead: [] as string[],
    };
    if (!loaded) {
      return {
        ok: true,
        rulesLoaded: false,
        version: '',
        obsoleteTotal: 0,
        conflictTotal: 0,
        ...emptyFindings,
      };
    }
    if (!gamePath) {
      return { ok: false, rulesLoaded: true, message: '还没有设置游戏目录', version: rules.version, empty: true };
    }
    const scan = await scanAll(gamePath);
    const folders = scan.list.map((m) => m.folder);
    const enabledNames = scan.list.filter((m) => m.enabled).map((m) => m.folder);
    const orderNames = scan.list
      .filter((m) => m.orderIndex !== null)
      .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0))
      .map((m) => m.folder);
    const findings = ruleFindings(rules, folders, orderNames, enabledNames);
    return {
      ok: true,
      rulesLoaded: true,
      version: rules.version,
      obsoleteTotal: rules.obsolete_mods.length,
      conflictTotal: rules.incompatible_pairs.length,
      mandatoryHead: mandatoryHead(rules, folders),
      ...findings,
    };
  });

  /** 规则包当前状态：导没导入、版本、各类条数、上次检查时间 */
  ipcMain.handle('rules:status', async () =>
    rulesStatusOf(await loadRulesStore(), await loadRulesUpdateState()),
  );

  /** 检查社区规则包更新：手动 force 不看节流；{ auto: true } 受开关和 24h / 游戏更新判定约束 */
  ipcMain.handle('rules:checkUpdate', async (_e, opts?: { auto?: boolean }) =>
    checkRulesUpdate(opts?.auto === true),
  );

  /**
   * 导入社区规则包。
   *
   * 接受上游仓库里那份原始 JSON（mandatory_obsolete_incompatible_dependencies.json），
   * 解析后只把用得到的字段存进 userData，原文件不复制、不外传。
   * 带 file 参数时直接用这个路径（拖文件到窗口上走的就是这条），不带就弹原生对话框。
   */
  ipcMain.handle('rules:import', async (_e, file?: string) => {
    let target: string;
    if (typeof file === 'string' && file.length > 0) {
      target = file;
    } else {
      const picked = await dialog.showOpenDialog({
        title: '选择 Servo-Modquisitor 的 mandatory_obsolete_incompatible_dependencies.json',
        properties: ['openFile'],
        filters: [{ name: 'JSON', extensions: ['json'] }],
      });
      if (picked.canceled || picked.filePaths.length === 0) {
        return { ok: false, canceled: true, message: '已取消' };
      }
      target = picked.filePaths[0];
    }

    if (extname(target).toLowerCase() !== '.json') {
      return { ok: false, message: '要选一个 JSON 文件' };
    }

    const info = await stat(target).catch(() => null);
    if (!info || !info.isFile()) return { ok: false, message: '文件不存在' };
    // 规则表正常七十来 KB；几 MB 的 JSON 是选错成模组库了
    if (info.size > 16 * 1024 * 1024) {
      return { ok: false, message: `文件 ${(info.size / 1024 / 1024).toFixed(0)} MB，太大，不像是规则表` };
    }

    let text: string;
    try {
      text = await readFile(target, 'utf8');
    } catch (err) {
      return { ok: false, message: `读不了这个文件：${describeError(err)}` };
    }

    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch (err) {
      return { ok: false, message: `不是合法的 JSON：${describeError(err)}` };
    }

    const parsed = parseRules(raw);
    if (!parsed.ok) return { ok: false, message: parsed.message };

    // 只有 version 说明不了什么：至少要有一条排序约束或一份过时清单，才算选对了文件
    const usable =
      parsed.rules.load_order.length +
      parsed.rules.obsolete_mods.length +
      parsed.rules.incompatible_pairs.length +
      parsed.rules.dependencies.length;
    if (usable === 0) {
      return { ok: false, message: '这个 JSON 里没有任何排序规则，可能选错了文件' };
    }

    const store: RulesStore = {
      version: parsed.rules.version,
      importedAt: Date.now(),
      source: basename(target),
      rules: parsed.rules,
    };
    await writeFileAtomic(rulesFile(), JSON.stringify(store));
    rulesStoreCache = store;
    setActiveRules(store.rules);
    // 手动导入后清掉条件请求头：下次在线检查要拿到完整响应，不能因为 304 停留在手动文件上
    const updateState = await loadRulesUpdateState();
    const nextState: RulesUpdateState = {
      ...updateState,
      etag: '',
      lastModified: '',
      latestVersion: store.version,
    };
    try {
      await saveRulesUpdateState(nextState);
    } catch (err) {
      logWarn('保存规则检查状态失败', { error: describeError(err) });
    }
    logInfo('导入社区规则包', {
      version: store.version,
      obsolete: store.rules.obsolete_mods.length,
      orderRules: store.rules.load_order.length,
      conflicts: store.rules.incompatible_pairs.length,
    });
    return rulesStatusOf(store, nextState);
  });

  ipcMain.handle('rules:clear', async () => {
    // 先删文件再清内存：删除失败时界面仍与磁盘一致；顺手删掉自动备份，避免旧规则残留
    await rm(rulesFile(), { force: true });
    await rm(`${rulesFile()}.bak`, { force: true });
    rulesStoreCache = null;
    setActiveRules(null);
    // 清掉 ETag，下次手动获取 / 自动获取都走完整响应
    const updateState = await loadRulesUpdateState();
    const nextState: RulesUpdateState = { ...updateState, etag: '', lastModified: '', latestVersion: '' };
    try {
      await saveRulesUpdateState(nextState);
    } catch (err) {
      logWarn('保存规则检查状态失败', { error: describeError(err) });
    }
    logInfo('移除社区规则包');
    return { ok: true };
  });

  /**
   * 打开上游数据文件的页面（规则表 / 模组中文名库）。
   *
   * 规则表是别人 GPL-3.0 的作品，程序不随包附带，只在运行时按用户操作 / 自动检查
   * 直接从上游 raw URL 读取并存在本机；这里保留「查看上游页面」入口，方便核对来源与许可证。
   * 两个文件在同一个上游目录里；只认白名单里的键，别让它变成「打开任意网址」的通道。
   */
  ipcMain.handle('data:openSource', async (_e, kind: string) => {
    const url = DATA_SOURCE_URLS[kind];
    if (!url) return { ok: false, message: '未知的数据类型' };
    await shell.openExternal(url);
    return { ok: true, url };
  });

  /** 扫完一遍顺手裁掉孤儿缓存；失败只写日志，绝不打扰界面 */
  ipcMain.handle('cache:prune', async () => {
    try {
      return await pruneOrphanCaches();
    } catch (err) {
      logWarn('清理孤儿缓存失败', { error: (err as Error).message });
      return { overrides: 0, meta: 0, covers: 0 };
    }
  });

  /** 把「必须排最前」的模组整体前置；名字由主进程自己算，不信渲染层传的顺序 */
  ipcMain.handle('order:moveTop', async (_e, names: string[]) => {
    const { gamePath } = await loadSettings();
    if (!gamePath) return { ok: false, message: '还没有设置游戏目录' };
    if (!Array.isArray(names) || names.length === 0) return { ok: false, message: '没有要前置的模组' };
    const safe = [...new Set(names.filter((n): n is string => typeof n === 'string' && isSafeFolderName(n)))];
    if (safe.length === 0) return { ok: false, message: '目录名都不合法' };
    // 前置属于「改顺序文件」的动作，dmf / base 拦掉
    const reserved = safe.filter((n) => isReservedFolder(n));
    if (reserved.length > 0) {
      return { ok: false, message: `${reserved.join('、')} 不能出现在加载顺序里，DML 自己会加载它` };
    }

    let moved: string[] = [];
    const result = await editOrder(
      '前置必装模组',
      (text) => {
        const r = moveModsToTop(text, safe);
        moved = r.moved;
        return r;
      },
      { names: safe },
    );
    return { ...result, moved };
  });

  /**
   * 一键修复顺序文件：四个任务对应四条最常见的「诊断里写了一段话，让你自己去改」。
   *
   * - missing：删掉指向不存在目录的行（模组被删了，顺序没同步）
   * - unlisted：把磁盘上有、文件里没的目录追加进去（装了模组但没生效）
   * - create：文件根本不存在时，按磁盘现状生成一份
   * - reserved：把 dmf / base 这类不该出现在顺序文件里的行清掉
   *
   * 走 applyEdit / writeFileAtomic，落盘前留 .bak，改坏了能捞回来。
   */
  ipcMain.handle('order:repair', async (_e, task: 'missing' | 'unlisted' | 'create' | 'reserved') => {
    const { gamePath } = await loadSettings();
    if (!gamePath) return { ok: false, message: '还没有设置游戏目录' };
    if (task !== 'missing' && task !== 'unlisted' && task !== 'create' && task !== 'reserved') {
      return { ok: false, message: '不认识的修复类型' };
    }

    const scan = await scanAll(gamePath);
    const folders = scan.list.map((m) => m.folder);
    const file = orderFile(gamePath);
    const current = await readTextFile(file);

    if (task === 'create') {
      // 文件已经存在就绝不覆盖 —— 那可能是用户手写了几十条注释的成果
      if (current !== null) return { ok: false, message: '顺序文件已经存在，不需要生成' };
      const text = buildOrderFromScratch(folders);
      const { backupPath } = await writeFileAtomic(file, text, { backup: false });
      logInfo('顺序文件：按磁盘生成', { count: folders.length, backup: backupPath ?? null });
      return { ok: true, created: true, count: folders.length };
    }

    if (current === null) return { ok: false, message: '还没有顺序文件，先生成一份' };

    if (task === 'missing') {
      let removed: string[] = [];
      const result = await editOrder(
        '清理失效行',
        (text) => {
          const r = removeMissingRows(text, folders);
          removed = r.removed;
          return r;
        },
        { mods: folders.length },
      );
      return { ...result, removed };
    }

    if (task === 'reserved') {
      // dmf / base 出现在顺序文件里是硬错误（游戏会起不来），这里一键清掉
      let removed: string[] = [];
      const result = await editOrder(
        '移除框架目录行',
        (text) => {
          const r = removeReservedRows(text);
          removed = r.removed;
          return r;
        },
        { mods: folders.length },
      );
      return { ...result, removed };
    }

    let added: string[] = [];
    const result = await editOrder(
      '补齐未登记模组',
      (text) => {
        const r = appendUnlistedRows(text, folders);
        added = r.added;
        return r;
      },
      { mods: folders.length },
    );
    return { ...result, added };
  });

  /**
   * 问题行上的单个小动作。
   *
   * 和 order:repair 分开的原因：repair 是「整类问题一把清」，quickFix 是
   * 「我就点这一条」。两者的容错要求不一样 —— 单条失败要能说清是哪条失败了。
   */
  ipcMain.handle(
    'order:quickFix',
    async (
      _e,
      kind: 'dedupe' | 'remove' | 'append' | 'move-after' | 'enable' | 'disable',
      payload: { name?: string; after?: string } = {},
    ) => {
      const { gamePath } = await loadSettings();
      if (!gamePath) return { ok: false, message: '还没有设置游戏目录' };
      const rawName = typeof payload.name === 'string' ? payload.name.trim() : '';
      if (kind !== 'dedupe' && (!rawName || !isSafeFolderName(rawName))) {
        return { ok: false, message: '模组目录名不合法' };
      }
      const name = rawName;

      // dmf / base 不进顺序文件（DML 自己加载它们，写进去游戏起不来）。
      // 「加入顺序」这个动作必须拦在这里，否则界面任何一处按钮都能把它写进去。
      if (kind === 'append' && isReservedFolder(name)) {
        return { ok: false, message: `${name} 不用加进加载顺序：DML 自己会加载它，写进去游戏会启动失败` };
      }

      switch (kind) {
        case 'dedupe':
          return editOrder('去重', (text) => dedupeMods(text));
        case 'remove':
          return editOrder('删除失效行', (text) => removeMod(text, name), { name });
        case 'append':
          return editOrder('加入顺序文件', (text) => appendMod(text, name), { name });
        case 'enable':
          return editOrder('启用', (text) => setEnabled(text, name, true), { name });
        case 'disable':
          return editOrder('禁用', (text) => setEnabled(text, name, false), { name });
        case 'move-after': {
          const after = typeof payload.after === 'string' ? payload.after.trim() : '';
          if (!after || !isSafeFolderName(after)) return { ok: false, message: '目标模组名不合法' };
          return editOrder('挪到依赖后面', (text) => moveModAfter(text, name, after), { name, after });
        }
        default:
          return { ok: false, message: '不认识的修复动作' };
      }
    },
  );

  /** 建 mods 目录：DML 装好了但 mods 没建时，别让用户去资源管理器里手点 */
  ipcMain.handle('game:createModsDir', async () => {
    const { gamePath } = await loadSettings();
    if (!gamePath) return { ok: false, message: '还没有设置游戏目录' };
    if (!existsSync(gamePath)) return { ok: false, message: '游戏目录已经不存在了' };
    const dir = modsDir(gamePath);
    if (existsSync(dir)) return { ok: true, existed: true };
    try {
      await mkdir(dir, { recursive: true });
      logInfo('新建 mods 目录', { dir });
      return { ok: true, existed: false };
    } catch (err) {
      logWarn('新建 mods 目录失败', { dir, error: describeError(err) });
      return { ok: false, message: describeError(err) };
    }
  });

  /** 打开游戏根目录：打补丁、放 bat、清空间这几件事都要它 */
  ipcMain.handle('game:openFolder', async () => {
    const { gamePath } = await loadSettings();
    if (!gamePath) return { ok: false, message: '还没有设置游戏目录' };
    if (!existsSync(gamePath)) return { ok: false, message: '游戏目录已经不存在了' };
    await shell.openPath(gamePath);
    return { ok: true };
  });

  // ---------- 外部模组数据库（中文名 / 作者 / 分类） ----------

  /**
   * 数据库存在 userData 里，只保留用得到的字段。
   *
   * 为什么不每次现读原始 JSON：那份文件 4 MB 多、四万多个字段，真正用到的
   * 只有目录名、中文名、作者、分类、链接。折一次存下来，启动时读几百 KB 就够了。
   */
  const modDbFile = (): string => join(app.getPath('userData'), 'mod-db.json');
  let modDbCache: ModDbStore | null | undefined;

  async function loadModDbStore(): Promise<ModDbStore | null> {
    if (modDbCache !== undefined) return modDbCache;
    const raw = await readTextFile(modDbFile());
    if (!raw) {
      modDbCache = null;
      return null;
    }
    try {
      const parsed = JSON.parse(raw) as ModDbStore;
      if (!parsed || !Array.isArray(parsed.entries)) {
        modDbCache = null;
        return null;
      }
      modDbCache = parsed;
      return parsed;
    } catch {
      // 文件坏了就当没有：界面会提示重新导入，不会因为一份缓存起不来
      modDbCache = null;
      return null;
    }
  }

  ipcMain.handle('moddb:status', async () => {
    const store = await loadModDbStore();
    if (!store) return { ok: true, imported: false, count: 0, withZh: 0, version: '', importedAt: 0, source: '' };
    return {
      ok: true,
      imported: true,
      count: store.entries.length,
      withZh: store.entries.filter((e) => e.zh).length,
      version: store.version,
      importedAt: store.importedAt,
      source: store.source,
      entries: store.entries,
    };
  });

  /**
   * 导入模组中文名库。
   *
   * 带 file 参数时直接用这个路径（拖文件到窗口上走的就是这条），不带就弹原生对话框。
   * 两条入口共用同一段解析逻辑 —— 拖拽能进来，就不用非得去点按钮找文件。
   */
  ipcMain.handle('moddb:import', async (_e, file?: string) => {
    let target: string;
    if (typeof file === 'string' && file.length > 0) {
      target = file;
    } else {
      const picked = await dialog.showOpenDialog({
        title: '选择 Servo-Modquisitor 的 mod_database.json',
        properties: ['openFile'],
        filters: [{ name: 'JSON', extensions: ['json'] }],
      });
      if (picked.canceled || picked.filePaths.length === 0) {
        return { ok: false, canceled: true, message: '已取消' };
      }
      target = picked.filePaths[0];
    }

    if (extname(target).toLowerCase() !== '.json') {
      return { ok: false, message: '要选 mod_database.json 这种 JSON 文件' };
    }

    // 先看大小再读：几 GB 的「JSON」读进内存会直接把主进程打死
    const info = await stat(target).catch(() => null);
    if (!info || !info.isFile()) return { ok: false, message: '文件不存在' };
    if (info.size > 64 * 1024 * 1024) {
      return { ok: false, message: `文件 ${(info.size / 1024 / 1024).toFixed(0)} MB，超过 64 MB 上限，不像是模组名库` };
    }

    let text: string;
    try {
      text = await readFile(target, 'utf8');
    } catch (err) {
      return { ok: false, message: `读不了这个文件：${describeError(err)}` };
    }

    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch (err) {
      return { ok: false, message: `不是合法的 JSON：${describeError(err)}` };
    }

    const parsed = parseModDatabase(raw);
    if (!parsed.ok) return { ok: false, message: parsed.message };

    const store: ModDbStore = {
      entries: parsed.entries,
      version: parsed.version,
      importedAt: Date.now(),
      source: basename(target),
    };
    await mkdir(dirname(modDbFile()), { recursive: true });
    await writeFile(modDbFile(), JSON.stringify(store), 'utf8');
    modDbCache = store;
    logInfo('导入模组数据库', { entries: store.entries.length, version: store.version, source: store.source });
    return {
      ok: true,
      message: parsed.message,
      count: store.entries.length,
      withZh: store.entries.filter((e) => e.zh).length,
      version: store.version,
      importedAt: store.importedAt,
      source: store.source,
    };
  });

  ipcMain.handle('moddb:clear', async () => {
    modDbCache = null;
    await rm(modDbFile(), { force: true });
    logInfo('移除模组数据库');
    return { ok: true };
  });

  ipcMain.handle('mod:openFolder', async (_e, folder: string) => {
    const { gamePath } = await loadSettings();
    if (!gamePath) return { ok: false, message: '还没有设置游戏目录' };
    // 渲染层传来的目录名不可信：`../../../Windows` 会被 join 成任意路径，先拦掉
    const safe = typeof folder === 'string' ? folder.trim() : '';
    if (!isSafeFolderName(safe)) return { ok: false, message: '文件夹名不合法' };
    const target = join(modsDir(gamePath), safe);
    if (!isInsideDir(modsDir(gamePath), target)) return { ok: false, message: '文件夹不在 mods 目录下' };
    if (!existsSync(target)) return { ok: false, message: '文件夹不存在' };
    await shell.openPath(target);
    return { ok: true };
  });

  // ---------- 安装 / 卸载 ----------

  /** 覆盖安装被替换下来的旧目录、以及主动卸载的模组都放这里，装错了还能捞回来 */
  const trashDir = (): string => join(app.getPath('userData'), 'trash');

  ipcMain.handle('mod:pickArchives', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openFile', 'multiSelections'],
      title: '选择模组压缩包（可多选）',
      filters: [
        { name: '模组压缩包 (zip / 7z / rar / tar)', extensions: ['zip', '7z', 'rar', 'tar', 'tgz', 'gz'] },
        { name: '全部文件', extensions: ['*'] },
      ],
    });
    // 用户报「装不上」时，最先要能分清是「没选到文件」还是「选了但被拒」，
    // 这两件事在界面上都只是一句提示，只有日志能还原现场
    logInfo('选包对话框返回', { canceled: result.canceled, picked: result.canceled ? 0 : result.filePaths.length });
    return result.canceled ? [] : result.filePaths;
  });

  /** 单个包的体检结果：只回传界面要显示的字段，文件清单截前 12 条，避免上万条 JSON 挤过 IPC */
  const buildPreview = async (archivePath: string) => {
    const { gamePath } = await loadSettings();
    if (!gamePath) return { ok: false as const, archivePath, message: '还没有设置游戏目录' };

    const read = await readArchive(archivePath);
    if (!read.ok) return { ok: false as const, archivePath, message: read.error };

    const plan = planFromEntries(read.entries, basename(archivePath));

    // DML 不是模组，装进 mods 是错的：单独标出来，界面换成「装到游戏目录」的入口
    const loader = detectModLoader(plan.files);
    if (loader.isLoader) {
      logInfo('识别到 Darktide Mod Loader 包', { name: basename(archivePath), reason: loader.reason });
      return {
        ok: true as const,
        archivePath,
        archiveName: plan.archiveName,
        kind: 'modLoader' as const,
        canInstall: false,
        modRoot: '',
        fileCount: plan.files.length,
        totalBytes: plan.totalBytes,
        hasModFile: false,
        wrapper: plan.wrapper,
        sampleFiles: plan.files.slice(0, 12).map((f) => f.targetPath),
        moreFiles: Math.max(0, plan.files.length - 12),
        warnings: ['这是 Darktide Mod Loader：要装到游戏根目录，不能放进 mods'],
        unsafe: plan.unsafe.slice(0, 5),
        targetExists: false,
      };
    }

    return {
      ok: true as const,
      archivePath,
      archiveName: plan.archiveName,
      kind: 'archive' as const,
      canInstall: plan.ok,
      modRoot: plan.modRoot,
      fileCount: plan.files.length,
      totalBytes: plan.totalBytes,
      hasModFile: plan.hasModFile,
      wrapper: plan.wrapper,
      sampleFiles: plan.files.slice(0, 12).map((f) => f.targetPath),
      moreFiles: Math.max(0, plan.files.length - 12),
      warnings: plan.warnings,
      unsafe: plan.unsafe.slice(0, 5),
      targetExists: plan.modRoot ? existsSync(join(modsDir(gamePath), plan.modRoot)) : false,
    };
  };

  /**
   * 文件夹体检：字段与压缩包那份完全对齐，界面不用写分支。
   * 只读扫描，不落盘 —— 用户勾完点安装才真正复制。
   */
  const buildFolderPreview = async (dir: string) => {
    const { gamePath } = await loadSettings();
    if (!gamePath) return { ok: false as const, archivePath: dir, message: '还没有设置游戏目录' };

    const preview = await previewFolder(dir);
    const already = isInsideDir(modsDir(gamePath), dir);
    const warnings = [...preview.warnings];
    if (already) warnings.unshift('这个文件夹已经在 mods 目录里了，不用再装一遍');
    if (preview.truncated) warnings.unshift('文件夹太大，超过文件数 / 体积上限，先只挑里面的模组目录');

    return {
      ok: true as const,
      archivePath: dir,
      archiveName: basename(dir),
      kind: 'folder' as const,
      canInstall: preview.hasModFile && !preview.truncated && !already,
      modRoot: preview.modRoot,
      fileCount: preview.fileCount,
      totalBytes: preview.totalBytes,
      hasModFile: preview.hasModFile,
      wrapper: null,
      sampleFiles: preview.sample,
      moreFiles: Math.max(0, preview.fileCount - preview.sample.length),
      warnings,
      unsafe: [] as string[],
      targetExists: existsSync(join(modsDir(gamePath), preview.modRoot)),
    };
  };

  /** 批量体检：拖拽和按钮都走这里，路径由渲染层经 webUtils 转交，这是唯一判定入口 */
  ipcMain.handle('mod:planBatch', async (_e, paths: string[]) => {
    const { gamePath } = await loadSettings();
    const incoming = Array.isArray(paths) ? paths : [];
    if (!gamePath) {
      logWarn('安装体检被拒：没有游戏目录', { paths: incoming });
      return { ok: false as const, message: '还没有设置游戏目录', items: [], rejected: [] };
    }

    const pick = pickItemsFromDrop(incoming);
    const items: Awaited<ReturnType<typeof buildPreview | typeof buildFolderPreview>>[] = [];
    const rejected = [...pick.rejected];

    for (const item of pick.items) {
      const isDir = await stat(item.path).then((s) => s.isDirectory()).catch(() => false);
      if (!isDir) {
        if (item.kind === 'folder') {
          rejected.push({ path: item.path, reason: '这是一个文件而不是文件夹；压缩包请用 zip / 7z / rar' });
          continue;
        }
        items.push(await buildPreview(item.path));
        continue;
      }

      // 文件夹：本身是模组就装它自己；否则往里找 —— 整合包常见的两层结构
      // （`XXX整合包/mods/<一堆模组>`）也能直接整包拖进来
      const search = await findModFolders(item.path);
      if (search.found.length === 0) {
        rejected.push({
          path: item.path,
          reason: search.truncated
            ? '目录太大，没在里面找到 .mod / info.json；请直接拖具体的模组文件夹'
            : '这个文件夹里没有 .mod 或 info.json，不像暗潮模组；整合包请拖里面的模组文件夹',
        });
        continue;
      }
      for (const dir of search.found) items.push(await buildFolderPreview(dir));
    }

    if (items.length === 0) {
      logWarn('安装体检被拒：没有可安装的包', {
        paths: incoming,
        rejected: rejected.map((r) => `${basename(r.path)} → ${r.reason}`),
      });
      return {
        ok: false as const,
        message: rejected[0]?.reason ?? '没有可安装的压缩包或模组文件夹',
        items: [],
        rejected,
      };
    }

    logInfo('安装体检完成', {
      total: items.length,
      rejected: rejected.length,
      items: items.map((i) => ({
        name: basename(i.archivePath),
        kind: 'kind' in i ? i.kind : 'archive',
        ok: i.ok,
        canInstall: 'canInstall' in i ? i.canInstall : false,
        message: 'message' in i ? i.message : null,
      })),
    });

    return { ok: true as const, items, rejected };
  });

  /** 批量落盘：逐个装，单个失败不影响后面的包，结果逐条回传 */
  /** 压缩包和文件夹混在一批里也没问题：installMany 会按磁盘上的真实类型分流 */
  ipcMain.handle('mod:installBatch', async (_e, archivePaths: string[], addToOrder: boolean, sources?: Record<string, { modId: number; fileId: number | null; version: string | null }>) => {
    const { gamePath } = await loadSettings();
    if (!gamePath) {
      logWarn('安装被拒：没有游戏目录');
      return { ok: false, message: '还没有设置游戏目录' };
    }

    // 这里不按扩展名过滤：文件夹没有扩展名，靠 stat 认类型（用户批准的是路径本身）
    const list: string[] = [];
    const seen = new Set<string>();
    for (const path of Array.isArray(archivePaths) ? archivePaths : []) {
      if (typeof path !== 'string' || path.trim() === '') continue;
      const key = path.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const info = await stat(path).catch(() => null);
      if (!info || !(info.isFile() || info.isDirectory())) continue;
      list.push(path);
    }
    if (list.length === 0) {
      logWarn('安装被拒：没有可安装的包', { archivePaths });
      return { ok: false, message: '没有可安装的压缩包或模组文件夹' };
    }
    logInfo('开始安装', { count: list.length, addToOrder, names: list.map((p) => basename(p)) });

    const results = await installMany(list, {
      modsDir: modsDir(gamePath),
      trashDir: trashDir(),
      orderFile: orderFile(gamePath),
      addToOrder,
      sources: sources && typeof sources === 'object' ? sources : undefined,
    });
    // 安装可能覆盖旧目录里的脚本/资源，不能只靠 mtime 判断缓存是否失效
    invalidateScanCache(modsDir(gamePath));

    // 一次拖 10 个进来只成功 3 个时，界面上一行行看太慢，日志里要能一眼看出是哪几个挂了
    for (const r of results) {
      if (r.ok) logInfo(`安装成功 ${r.modRoot ?? r.name}`, { backup: r.backupPath ?? null, enabled: r.enabled });
      else logError(`安装失败 ${r.name}`, { error: r.error ?? '未说明' });
    }

    // 装完在后台按名字认领 N 网编号：整批装完再一次性搜，不拖慢返回
    const installed = results.filter((r) => r.ok && r.modRoot).map((r) => r.modRoot as string);
    if (installed.length > 0) {
      void autoLinkMissing(installed)
        .then((s) => broadcastAutoLinked(s, 'install'))
        .catch((err: Error) => logWarn('自动关联出错', { error: err.message }));
    }
    return { ok: true, results };
  });

  /**
   * 单独装 Darktide Mod Loader：解到游戏根目录，不是 mods。
   *
   * 走的是和普通安装不同的落点，所以单独一个入口，由渲染层在体检发现
   * `kind === 'modLoader'` 时显式调用 —— 不会有人误触，也不会被批量安装带进来。
   */
  ipcMain.handle('mod:installLoader', async (_e, paths: string[]) => {
    const { gamePath } = await loadSettings();
    if (!gamePath) {
      logWarn('安装 Mod Loader 被拒：没有游戏目录');
      return { ok: false, message: '还没有设置游戏目录' };
    }

    const list = (Array.isArray(paths) ? paths : []).filter((p) => typeof p === 'string' && p.length > 0);
    if (list.length === 0) return { ok: false, message: '没有选择任何文件' };

    const results: Array<Record<string, unknown>> = [];
    for (const path of list) {
      const name = basename(path);
      const read = await readArchive(path);
      if (!read.ok) {
        results.push({ name, ok: false, error: read.error });
        continue;
      }
      const plan = planFromEntries(read.entries, name);
      if (!plan.ok) {
        results.push({ name, ok: false, error: plan.warnings[0] ?? '压缩包体检未通过' });
        continue;
      }
      const hit = detectModLoader(plan.files);
      if (!hit.isLoader) {
        results.push({ name, ok: false, error: '这个包不是 Darktide Mod Loader' });
        continue;
      }

      const outcome = await installModLoader(read.entries, plan, {
        gameDir: gamePath,
        trashDir: trashDir(),
      });
      invalidateScanCache(modsDir(gamePath));
      logInfo(`安装 Mod Loader ${name}`, {
        ok: outcome.ok,
        written: outcome.written,
        replaced: outcome.replaced,
        same: outcome.same,
        keptOrderFile: outcome.keptOrderFile,
        backup: outcome.backupDir,
        error: outcome.error ?? null,
      });
      results.push({
        name,
        ok: outcome.ok,
        written: outcome.written,
        replaced: outcome.replaced,
        same: outcome.same,
        keptOrderFile: outcome.keptOrderFile,
        backupDir: outcome.backupDir,
        error: outcome.error,
      });
    }

    return { ok: results.some((r) => r.ok === true), results };
  });
  ipcMain.handle('links:autoFill', async () => {
    // 手动点的这一次，结果直接走 invoke 的返回值回界面。
    // 以前这里还顺手广播了一次 modlinks:auto，界面两边都接 → 同一句提示弹两遍。
    return autoLinkMissing(null);
  });

  /**
   * 「待挑清单」：搜到多条结果的那些目录。
   *
   * 主进程持有唯一一份（落盘），界面只读。已经关联好、或者目录已经不在了的都剔掉，
   * 免得重启后弹出一串点不动的行。
   */
  ipcMain.handle('links:pendingPicks', async () => {
    const { gamePath } = await loadSettings();
    const { items } = await readPendingPicks();
    const links = await loadModLinks();
    const dir = gamePath ? modsDir(gamePath) : '';
    const existingFolders = dir
      ? new Set((await readdir(dir).catch(() => [] as string[])).map((name) => name.toLowerCase()))
      : null;
    const alive = items.filter(
      (item) => !links.has(item.folder) && (!existingFolders || existingFolders.has(item.folder.toLowerCase())),
    );
    return { ok: true, items: alive };
  });

  /**
   * 某一行的候选列表：让用户真的能「挑」，而不是只丢一个空输入框回去。
   *
   * 关键词规则与自动关联完全一致（清洗 → 拆驼峰兜底），这样「这里看到几条」
   * 和「自动关联为什么留空」对得上。只返回元信息，不下载任何东西。
   */
  ipcMain.handle('links:candidates', async (_e, folder: string) => {
    // message 只写进日志和兜底展示；界面按 code 自己翻译，免得英文界面弹出中文报错
    const empty = (code: string, message: string) => ({
      ok: false,
      code,
      message,
      keyword: '',
      total: 0,
      items: [] as LinkCandidate[],
    });
    const safe = typeof folder === 'string' ? folder.trim() : '';
    if (!isSafeFolderName(safe)) return empty('badFolder', '模组目录名不合法');

    const { gamePath, apiKey } = await loadSettings();
    if (!gamePath) return empty('noGamePath', '还没有设置游戏目录');
    if (!apiKey) return empty('noApiKey', '还没填 Nexus API Key，搜不到候选');

    const scan = await scanAll(gamePath);
    const mod = scan.list.find((item) => item.folder === safe);
    if (!mod) return empty('modNotFound', `找不到 mods/${safe}，先重新扫描一次`);

    const keyword = toSearchQuery(searchNameFor(mod)).keyword;
    if (!keyword) return empty('noKeyword', '这个目录名里没有能用来搜的字');

    // total 是 N 网真实命中数，列表只取前 10 条，界面上要能说清“共几条、列了几条”
    const collect = async (word: string): Promise<{ nodes: NexusMod[]; total: number } | null> => {
      const res = await nexusGraphql(buildModSearchQuery({ keyword: word, count: 10 }), apiKey);
      if (!res.ok) return null;
      return { nodes: parseModSearch(res.data), total: totalCountOf(res.data) };
    };

    let usedKeyword = keyword;
    let hit = await collect(keyword);
    if (hit && hit.nodes.length === 0) {
      for (const fallback of camelFallbackKeywords(keyword)) {
        const retry = await collect(fallback);
        if (!retry) continue;
        usedKeyword = fallback;
        hit = retry;
        if (retry.nodes.length > 0) break;
      }
    }
    if (!hit)
      return { ok: false, code: 'nexusError', message: 'N 网没返回结果，等一会儿再试', keyword: usedKeyword, total: 0, items: [] };
    const nodes = hit.nodes;

    // 同一个编号已经绑在别的目录上时标出来：挑重复了不会拦，但得让人看见
    const links = await loadModLinks();
    const items: LinkCandidate[] = nodes.map((node) => {
      const owner = [...links.entries()].find(([other, link]) => other !== safe && link.modId === node.id);
      return {
        modId: node.id,
        name: node.name,
        author: node.author,
        summary: node.summary,
        version: node.version,
        downloads: node.downloads,
        updatedAt: node.updatedAt,
        usedBy: owner ? owner[0] : null,
        pictureUrl: node.pictureUrl,
      };
    });
    logInfo('列出候选模组', { folder: safe, keyword: usedKeyword, count: items.length, total: hit.total });
    return { ok: true, keyword: usedKeyword, total: hit.total, items };
  });

  ipcMain.handle('mod:uninstall', async (event, folder: string) => {
    const { gamePath } = await loadSettings();
    if (!gamePath) return { ok: false, message: '还没有设置游戏目录' };

    // 框架目录不给卸：dmf 一卸所有模组全部失效，base 是 DML 自带的资源目录、
    // 删掉 loader 自己就崩。这两个不是「用户的模组」，不该出现在可卸载的清单里。
    if (isReservedFolder(folder)) {
      return { ok: false, message: `${folder} 是 DML 的框架目录，不能卸载。要换版本请直接覆盖安装` };
    }

    // 卸载是不可逆操作的第一环，原生对话框二次确认，不靠界面上的按钮位置
    const win = BrowserWindow.fromWebContents(event.sender);
    const options = {
      type: 'warning' as const,
      buttons: [tm('取消', 'Cancel'), tm('卸载', 'Uninstall')],
      defaultId: 0,
      cancelId: 0,
      title: tm('卸载模组', 'Uninstall mod'),
      message: tm(`卸载 ${folder}？`, `Uninstall ${folder}?`),
      detail: tm(
        '文件夹会移到回收站（用户数据目录下的 trash），需要时可以找回；加载顺序里的登记会一并删除。',
        'The folder goes to the trash (trash folder under app data) and can be restored later. Its entry in the load order is removed too.',
      ),
    };
    const answer = win ? await dialog.showMessageBox(win, options) : await dialog.showMessageBox(options);
    if (answer.response !== 1) return { ok: false, message: '已取消' };

    const outcome = await uninstallMod(modsDir(gamePath), trashDir(), folder);
    if (!outcome.ok) {
      logError(`卸载失败 ${folder}`, { error: outcome.error ?? '未说明' });
      return { ok: false, message: outcome.error ?? '卸载失败' };
    }
    invalidateScanCache(modsDir(gamePath));

    // 目录没了，顺序文件里那一行就成了「指向不存在的文件夹」，一起清掉
    const file = orderFile(gamePath);
    const current = (await readTextFile(file)) ?? '';
    const edit = removeMod(current, folder);
    if (edit.changed) await writeFileAtomic(file, edit.text);

    logInfo(`卸载 ${folder}`, { trash: outcome.trashPath ?? null, orderCleaned: edit.changed });
    await forgetTags([folder]);
    return { ok: true, trashPath: outcome.trashPath, orderCleaned: edit.changed };
  });

  /**
   * 批量卸载：只弹一次确认框，把要删的清单摊在 detail 里。
   * 逐个走 uninstallMod，某一个失败不影响后面的，最后统一报数。
   */
  ipcMain.handle('mod:uninstallMany', async (event, folders: string[]) => {
    const list = (Array.isArray(folders) ? folders : []).filter(
      (folder): folder is string => typeof folder === 'string' && folder.length > 0,
    );
    if (list.length === 0) return { ok: false, message: '没有选中模组' };

    // 框架目录从批量清单里剔掉：渲染层本来就看不到这两行，这里再兜一次，
    // 免得哪天界面改动把 base / dmf 混进勾选集，一次删掉整个 DML
    const reserved = list.filter((f) => isReservedFolder(f));
    if (reserved.length > 0) {
      return { ok: false, message: `${reserved.join('、')} 是 DML 的框架目录，不能卸载` };
    }

    const { gamePath } = await loadSettings();
    if (!gamePath) return { ok: false, message: '还没有设置游戏目录' };

    const preview = list.slice(0, 10).join('\n');
    const rest = list.length > 10 ? `\n…还有 ${list.length - 10} 个` : '';
    const win = BrowserWindow.fromWebContents(event.sender);
    const options = {
      type: 'warning' as const,
      buttons: [tm('取消', 'Cancel'), tm(`卸载 ${list.length} 个`, `Uninstall ${list.length}`)],
      defaultId: 0,
      cancelId: 0,
      title: tm('批量卸载模组', 'Uninstall mods'),
      message: tm(`确定卸载这 ${list.length} 个模组？`, `Uninstall these ${list.length} mods?`),
      detail: tm(
        `${preview}${rest}\n\n文件夹会移到回收站（用户数据目录下的 trash），加载顺序里的登记会一并删除。`,
        `${preview}${rest}\n\nFolders go to the trash (trash folder under app data); their entries in the load order are removed too.`,
      ),
    };
    const answer = win ? await dialog.showMessageBox(win, options) : await dialog.showMessageBox(options);
    if (answer.response !== 1) return { ok: false, message: '已取消' };

    const file = orderFile(gamePath);
    let orderText = (await readTextFile(file)) ?? '';
    let orderCleaned = false;
    const failed: { folder: string; message: string }[] = [];

    for (const folder of list) {
      const outcome = await uninstallMod(modsDir(gamePath), trashDir(), folder);
      if (!outcome.ok) {
        failed.push({ folder, message: outcome.error ?? '卸载失败' });
        continue;
      }
      const edit = removeMod(orderText, folder);
      if (edit.changed) {
        orderText = edit.text;
        orderCleaned = true;
      }
    }

    if (orderCleaned) await writeFileAtomic(file, orderText);
    if (list.length > failed.length) invalidateScanCache(modsDir(gamePath));

    // 标签只清掉真删掉的那些，失败的还留着
    const failedFolders = new Set(failed.map((f) => f.folder));
    await forgetTags(list.filter((folder) => !failedFolders.has(folder)));

    const removed = list.length - failed.length;
    logInfo(`批量卸载 ${removed}/${list.length}`, { failed: failed.map((f) => f.folder), orderCleaned });
    return { ok: removed > 0, removed, failed, orderCleaned };
  });

  /* ---------------- 分类标签 ---------------- */

  ipcMain.handle('mods:tags', async () => ({ ok: true, tags: await loadModTags() }));

  ipcMain.handle('mods:setTags', async (_e, folder: string, tags: string[]) => {
    if (!isSafeFolderName(folder)) return { ok: false, message: '目录名不合法' };
    const clean = normalizeTags(tags);
    const map = { ...(await loadModTags()) };
    if (clean.length === 0) delete map[folder];
    else map[folder] = clean;
    await saveModTags(map);
    for (const tag of clean) await ensureTagGroup(tag);
    return { ok: true, tags: clean };
  });

  /** 一次给多个模组贴同一个标签，卡片视图里挑着打标方便些 */
  ipcMain.handle('mods:addTagMany', async (_e, folders: string[], tag: string) => {
    const clean = normalizeTags([tag]);
    if (clean.length === 0) return { ok: false, message: '标签是空的' };
    const name = clean[0];
    const list = (Array.isArray(folders) ? folders : []).filter((f): f is string => typeof f === 'string' && isSafeFolderName(f));
    if (list.length === 0) return { ok: false, message: '没有选中模组' };

    const map = { ...(await loadModTags()) };
    let changed = 0;
    for (const folder of list) {
      const current = map[folder] ?? [];
      if (current.some((t) => t.toLowerCase() === name.toLowerCase())) continue;
      const next = normalizeTags([...current, name]);
      if (next.length === current.length) continue;
      map[folder] = next;
      changed++;
    }
    if (changed > 0) await saveModTags(map);
    await ensureTagGroup(name);
    return { ok: true, changed, tag: name };
  });

  /* ---------------- 分类清单（先建后用） ----------------
   * 界面上「分类」是一份可管理的清单：批量条、右键菜单、编辑弹窗都从这里选，
   * 不用每次凭记忆重敲名字。
   */

  ipcMain.handle('tags:groups', async () => {
    const [groups, map] = await Promise.all([loadTagGroups(), loadModTags()]);
    return { ok: true, groups, counts: countTags(map) };
  });

  ipcMain.handle('tags:create', async (_e, raw: string) => {
    const name = normalizeTagName(raw);
    if (!name) return { ok: false, message: '分类名不能是空的' };
    const groups = await loadTagGroups();
    if (indexTagName(groups, name) >= 0) return { ok: false, message: '这个分类已经存在了' };
    if (groups.length >= MAX_TAG_GROUPS) return { ok: false, message: `分类最多 ${MAX_TAG_GROUPS} 个` };
    const next = [...groups, name];
    await saveTagGroups(next);
    logInfo(`分类：新建 ${name}`, { total: next.length });
    return { ok: true, groups: next, name };
  });

  ipcMain.handle('tags:rename', async (_e, from: string, to: string) => {
    const target = normalizeTagName(to);
    if (!target) return { ok: false, message: '新名字不能是空的' };
    const [map, groups] = await Promise.all([loadModTags(), loadTagGroups()]);
    if (indexTagName(groups, from) < 0) return { ok: false, message: '这个分类已经不在了' };
    const out = renameTagEverywhere(map, groups, from, target);
    await saveModTags(out.map);
    await saveTagGroups(out.groups);
    logInfo(`分类：改名 ${from} → ${target}`);
    return { ok: true, groups: out.groups, tags: out.map, name: target };
  });

  /** 删分类：清单里去掉，已经在模组上的这条也一起摘掉 */
  ipcMain.handle('tags:delete', async (_e, name: string) => {
    const [map, groups] = await Promise.all([loadModTags(), loadTagGroups()]);
    const out = removeTagEverywhere(map, groups, name);
    await saveModTags(out.map);
    await saveTagGroups(out.groups);
    logInfo(`分类：删除 ${name}`, { groups: out.groups.length });
    return { ok: true, groups: out.groups, tags: out.map };
  });

  /** 从选中模组上摘掉某个分类 —— 「全选贴错了怎么撤」就是这个 */
  ipcMain.handle('tags:removeMany', async (_e, folders: string[], name: string) => {
    const key = name.trim().toLowerCase();
    if (!key) return { ok: false, message: '没指定分类' };
    const list = (Array.isArray(folders) ? folders : []).filter(
      (f): f is string => typeof f === 'string' && isSafeFolderName(f),
    );
    if (list.length === 0) return { ok: false, message: '没有选中模组' };
    const map = { ...(await loadModTags()) };
    let changed = 0;
    for (const folder of list) {
      const current = map[folder] ?? [];
      const next = current.filter((tag) => tag.toLowerCase() !== key);
      if (next.length === current.length) continue;
      if (next.length === 0) delete map[folder];
      else map[folder] = next;
      changed++;
    }
    if (changed > 0) await saveModTags(map);
    return { ok: true, changed };
  });

  /** 清空选中模组的全部分类（分类本身的定义保留） */
  ipcMain.handle('tags:clearMany', async (_e, folders: string[]) => {
    const list = (Array.isArray(folders) ? folders : []).filter(
      (f): f is string => typeof f === 'string' && isSafeFolderName(f),
    );
    if (list.length === 0) return { ok: false, message: '没有选中模组' };
    const map = { ...(await loadModTags()) };
    let changed = 0;
    for (const folder of list) {
      if (!map[folder]) continue;
      delete map[folder];
      changed++;
    }
    if (changed > 0) await saveModTags(map);
    return { ok: true, changed };
  });

  // ---------- nxm / Nexus 账号 ----------

  ipcMain.handle('nxm:list', async () => loadPending());

  ipcMain.handle('nxm:remove', async (_e, id: string) => {
    const items = await loadPending();
    await savePending(items.filter((item) => item.id !== id));
    return { ok: true };
  });

  ipcMain.handle('nxm:clear', async () => {
    await savePending([]);
    return { ok: true };
  });

  ipcMain.handle('nxm:registerProtocol', async () => {
    const ok = registerNxmProtocol();
    return ok
      ? { ok: true, message: '已注册，之后在网站点「Mod Manager Download」会直接进本工具' }
      : { ok: false, message: '注册失败：可能被杀软拦了，或系统里已有别的 nxm 处理程序' };
  });

  ipcMain.handle('nxm:openModPage', async (_e, modId: number) => {
    if (!Number.isInteger(modId) || modId <= 0) return { ok: false, message: '模组编号不对' };
    await shell.openExternal(`https://www.nexusmods.com/${DARKTIDE_GAME}/mods/${modId}`);
    return { ok: true };
  });

  /**
   * 打开「文件页」：发现页里点某个具体版本的下载按钮时用。
   * 和上面的介绍页不是一回事——介绍页落地后还得自己找 Files 标签，
   * 这里直接带 tab=files，有 fileId 再带 file_id，网页会定位到那一行。
   */
  ipcMain.handle('nxm:openFilePage', async (_e, modId: number, fileId: number | null) => {
    if (!Number.isInteger(modId) || modId <= 0) return { ok: false, message: '模组编号不对' };
    if (fileId !== null && (!Number.isInteger(fileId) || fileId <= 0)) {
      return { ok: false, message: '文件编号不对' };
    }
    const url = modFilePageUrl(modId, fileId ?? null);
    await shell.openExternal(url);
    return { ok: true, url };
  });

  /**
   * 打开 N 网的搜索页。手动关联时用：用户不记得编号，先在站内按名字搜出条目，
   * 再把地址栏里的链接贴回来。关键词走 encodeURIComponent，不接受整条 URL。
   */
  ipcMain.handle('nexus:searchPage', async (_e, keyword: string) => {
    // 目录名不等于模组标题：下划线、标点丢进 N 网的搜索框都是零结果，
    // 先洗成「人写的标题」再搜（见 core/searchQuery.ts）
    const query = toSearchQuery(keyword);
    if (!query.keyword) return { ok: false, message: '没有可搜索的名字' };

    const url = `https://www.nexusmods.com/${DARKTIDE_GAME}/search/?gsearch=${encodeURIComponent(query.keyword)}`;
    await shell.openExternal(url);
    return { ok: true, url, keyword: query.keyword, raw: query.raw, changed: query.changed };
  });


  /**
   * nxm 请求：本工具不再自带下载器，直接把文件页交给系统浏览器，
   * 用户在那里点「Slow download」，压缩包下载完再用「安装」导进来。
   */
  ipcMain.handle('nxm:download', async (_e, id: string) => {
    const item = (await loadPending()).find((p) => p.id === id);
    if (!item) return { ok: false, message: '这条请求已经不在了，刷新一下列表' };

    const url = modFilePageUrl(item.modId, item.fileId);
    await shell.openExternal(url);
    logInfo('nxm 请求转交浏览器', { modId: item.modId, fileId: item.fileId });
    return { ok: true, opened: true, message: '已在浏览器打开文件页，点 Slow download 下载后拖进本程序安装', modPageUrl: url };
  });

  /* ---------------- 导出：整合包 / 表格 ----------------
   * 这里只做「校验 + 弹保存框 + 交任务」；真正的打包在 core/packWriter.ts，
   * 那边能用临时目录跑真打包，验证包里到底有什么。
   */

  interface ExportPackRequest {
    folders: string[];
    includeFiles: boolean;
    rows: ExportModRow[];
  }

  ipcMain.handle('export:modpack', async (event, req: ExportPackRequest) => {
    const { gamePath } = await loadSettings();
    if (!gamePath) return { ok: false, message: '还没设置游戏目录' };
    const dir = modsDir(gamePath);
    if (!existsSync(dir)) return { ok: false, message: 'mods 目录不存在，先确认游戏路径' };

    const folders = Array.isArray(req?.folders) ? req.folders.filter((f) => typeof f === 'string') : [];
    if (folders.length === 0) return { ok: false, message: '没有可导出的模组' };
    if (folders.length > 500) return { ok: false, message: '一次最多导出 500 个模组' };
    for (const folder of folders) {
      // 目录名一律重新校验：渲染进程传来的字符串不能直接当路径用
      if (!isSafeFolderName(folder)) return { ok: false, message: `目录名不合法：${folder.slice(0, 60)}` };
      if (!existsSync(join(dir, folder))) return { ok: false, message: `找不到 mods/${folder}，刷新一下列表` };
    }
    const includeFiles = req?.includeFiles !== false;

    // 清单只认这些目录，多出来的行一律丢掉，免得「清单里有、包里没有」
    const wanted = new Set(folders.map((f) => f.toLowerCase()));
    const rows = (Array.isArray(req?.rows) ? req.rows : []).filter(
      (row) => row && typeof row.folder === 'string' && wanted.has(row.folder.toLowerCase()),
    );

    const manifest = buildManifest(rows, {
      toolVersion: app.getVersion(),
      exportedAt: new Date().toISOString(),
      includeFiles,
    });

    const owner = BrowserWindow.fromWebContents(event.sender);
    const now = new Date();
    const options = {
      title: '导出模组整合包',
      defaultPath: join(app.getPath('documents'), packFileName(now)),
      filters: [{ name: 'ZIP 压缩包', extensions: ['zip'] }],
    };
    const answer = owner ? await dialog.showSaveDialog(owner, options) : await dialog.showSaveDialog(options);
    if (answer.canceled || !answer.filePath) return { ok: false, canceled: true };

    const target = answer.filePath;
    const tool = findSevenZip('zip');
    // 估算体积取扫描结果里的 bytes，不再去磁盘上重算一遍
    const estimatedBytes = includeFiles
      ? rows.reduce((sum, row) => sum + (Number.isFinite(row.bytes) ? row.bytes : 0), 0)
      : 0;

    const written = await writeModPack({
      modsDir: dir,
      orderFile: orderFile(gamePath),
      folders,
      includeFiles,
      manifest: manifestJson(manifest),
      readme: buildPackReadme(manifest),
      target,
      sevenZipExe: tool && tool.kind === '7z' ? tool.exe : null,
      estimatedBytes,
    });
    if (!written.ok) {
      logWarn('导出整合包失败', { error: written.message });
      return { ok: false, message: written.message };
    }

    logInfo('导出整合包', { files: folders.length, includeFiles, bytes: written.bytes });
    return {
      ok: true,
      path: target,
      name: basename(target),
      bytes: written.bytes,
      modCount: folders.length,
      includeFiles,
    };
  });

  ipcMain.handle('export:table', async (event, req: { headers: string[]; rows: Array<Array<string | number | null>> }) => {
    const headers = (Array.isArray(req?.headers) ? req.headers : []).filter(
      (h): h is string => typeof h === 'string' && h.length > 0,
    );
    if (headers.length === 0) return { ok: false, message: '没有表头' };
    const rows = Array.isArray(req?.rows) ? req.rows.slice(0, 20000) : [];
    if (rows.length === 0) return { ok: false, message: '没有可导出的模组' };

    // 单元格只留字符串和数字：渲染进程理论上不会传别的，这里兜一层
    const clean = rows.map((row) =>
      (Array.isArray(row) ? row : []).slice(0, headers.length).map((cell) =>
        typeof cell === 'string' || typeof cell === 'number' ? cell : null,
      ),
    );
    const csv = buildCsv(headers, clean);

    const owner = BrowserWindow.fromWebContents(event.sender);
    const options = {
      title: '导出模组表格',
      defaultPath: join(app.getPath('documents'), tableFileName(new Date())),
      filters: [{ name: 'CSV 表格', extensions: ['csv'] }],
    };
    const answer = owner ? await dialog.showSaveDialog(owner, options) : await dialog.showSaveDialog(options);
    if (answer.canceled || !answer.filePath) return { ok: false, canceled: true };

    try {
      await writeFile(answer.filePath, csv, 'utf8');
      const info = await stat(answer.filePath);
      logInfo('导出模组表格', { rows: clean.length, bytes: info.size });
      return { ok: true, path: answer.filePath, name: basename(answer.filePath), bytes: info.size, rows: clean.length };
    } catch (err) {
      logWarn('导出模组表格失败', { error: (err as Error).message });
      return { ok: false, message: (err as Error).message };
    }
  });

  /* ---------------- 翻译 ---------------- */

  ipcMain.handle('translate:status', async () => {
    const { translate } = await loadSettings();
    const offline = offlineStatus();
    return {
      ok: true,
      engine: translate.engine,
      // 「配置好了」按引擎分别判：离线只要模型在磁盘上就可用，不看密钥
      configured:
        translate.engine === 'offline'
          ? offline.state === 'ready'
          : Boolean(translate.appKey && translate.appSecret),
      enabled: translate.enabled,
      names: translate.names,
      offline,
    };
  });

  /** 切换引擎。只改设置，不动已保存的密钥：随时可以切回去 */
  ipcMain.handle('translate:setEngine', async (_e, engine: 'offline' | 'youdao') => {
    const current = await loadSettings();
    const next = engine === 'youdao' ? 'youdao' : 'offline';
    await saveSettings({ ...current, translate: { ...current.translate, engine: next } });
    logInfo('切换翻译引擎', { engine: next });
    return { ok: true, engine: next };
  });

  /** 离线模型状态：界面轮询/首次打开时用 */
  ipcMain.handle('translate:offlineStatus', async () => ({ ok: true, ...offlineStatus() }));

  /**
   * 下载并加载离线模型。
   * 114 MB 走镜像通常十几秒，慢的时候要几分钟；进度通过 translate:offlineProgress 推送，
   * 这里等它加载完再返回，前端的按钮在等待期间保持 loading。
   */
  ipcMain.handle('translate:offlinePrepare', async () => {
    try {
      await ensureOfflineLoaded();
      return { ok: true, ...offlineStatus() };
    } catch (err) {
      return { ...offlineStatus(), ok: false, message: describeError(err) };
    }
  });

  ipcMain.handle('translate:openConsole', async () => {
    await shell.openExternal(YOUDAO_CONSOLE);
    return { ok: true };
  });

  /**
   * 保存密钥并立刻用一句固定文本试一次。
   * 只有真的翻成功才落盘：填错了当场就知道，不用等到翻简介时才失败。
   */
  ipcMain.handle('translate:save', async (_e, payload: { appKey?: string; appSecret?: string; enabled?: boolean }) => {
    const appKey = (payload?.appKey ?? '').trim();
    const appSecret = (payload?.appSecret ?? '').trim();
    const enabled = payload?.enabled ?? true;
    if (!appKey || !appSecret) return { ok: false, message: '应用 ID 和应用密钥都要填' };

    const probe = await translateText({ appKey, appSecret, q: 'This mod shows your true level.', to: 'zh-CHS' });
    if (!probe.ok) return { ok: false, message: probe.message ?? '测试失败' };

    const current = await loadSettings();
    // 用展开而不是整体替换：names 这类后加的开关不能因为保存密钥被抹掉
    await saveSettings({ ...current, translate: { ...current.translate, appKey, appSecret, enabled } });
    return { ok: true, message: '连接正常', sample: probe.translation };
  });

  ipcMain.handle('translate:setEnabled', async (_e, enabled: boolean) => {
    const current = await loadSettings();
    await saveSettings({ ...current, translate: { ...current.translate, enabled: Boolean(enabled) } });
    return { ok: true };
  });

  /**
   * 账号配额：借 users/validate 的响应头读余量，顺带更新缓存的账号状态。
   * 只读，不改任何设置；没有 key 直接说清楚，不去打接口。
   */
  ipcMain.handle('nexus:quota', async () => {
    const { apiKey } = await loadSettings();
    const result = await nexusQuota(apiKey);
    if (!result.ok) return { ok: false, message: result.message ?? '拿不到配额' };

    // 账号昵称与会员状态可能变了（续费/换号），顺手同步一份
    if (result.user) {
      const current = await loadSettings();
      const account = { name: result.user.name, isPremium: result.user.isPremium };
      if (current.account?.name !== account.name || current.account?.isPremium !== account.isPremium) {
        await saveSettings({ ...current, account });
      }
    }
    return { ok: true, quota: result.quota, user: result.user, message: result.message };
  });

  /** 名称翻译开关：关掉后列表只显示英文原名，不再为新出现的名字花额度 */
  ipcMain.handle('translate:setNames', async (_e, names: boolean) => {
    const current = await loadSettings();
    await saveSettings({ ...current, translate: { ...current.translate, names: Boolean(names) } });
    return { ok: true };
  });

  /** 翻一段文本（模组简介）：命中缓存不消耗额度 */
  ipcMain.handle('translate:text', async (_e, text: string) => {
    const { translate } = await loadSettings();
    if (!translate.enabled) return { ok: false, message: '翻译已关闭，去设置页打开' };
    return runTranslate(typeof text === 'string' ? text : '');
  });

  /** 翻译中心用：缓存条数与占用，让用户知道清一次能省多少 */
  ipcMain.handle('translate:cacheStats', async () => {
    const cache = await loadTranslateCache();
    const raw = (await readTextFile(translateCacheFile())) ?? '';
    let bytes = 0;
    try {
      bytes = Buffer.byteLength(raw, 'utf8');
    } catch {
      bytes = 0;
    }
    return { ok: true, count: cache.size, bytes };
  });

  /**
   * 清空译文缓存。只删缓存文件内容，不动密钥设置。
   * 清完内存里那份也一起清，否则这一轮还会命中旧译文，看起来像没清掉。
   */
  ipcMain.handle('translate:clearCache', async () => {
    const cache = await loadTranslateCache();
    const cleared = cache.size;
    // 先停掉还没落盘的旧定时器，防止清空后又被旧数据写回去
    if (translateCacheTimer) {
      clearTimeout(translateCacheTimer);
      translateCacheTimer = null;
    }
    cache.clear();
    await writeFileAtomic(translateCacheFile(), '{}', { backup: false });
    await rm(`${translateCacheFile()}.bak`, { force: true });
    logInfo('清空译文缓存', { cleared });
    return { ok: true, cleared };
  });

  /* ---------- 诊断与日志 ---------- */

  ipcMain.handle('diag:run', async () => {
    try {
      const { result } = await collectDiagnoseFacts();
      logInfo('诊断完成', { error: result.counts.error, warn: result.counts.warn });
      return { ok: true, ...result };
    } catch (err) {
      logError('诊断失败', { error: (err as Error).message });
      return { ok: false, message: `检查过程中出错：${(err as Error).message}` };
    }
  });

  /** 报告文本由主进程拼：事实只在这里，不必再把整份 facts 过一遍 IPC */
  ipcMain.handle('diag:report', async () => {
    const { facts, result } = await collectDiagnoseFacts();
    const text = formatDiagnoseReport(facts, result, new Date());
    clipboard.writeText(text);
    logInfo('诊断报告已复制');
    return { ok: true, text, bytes: Buffer.byteLength(text, 'utf8') };
  });

  ipcMain.handle('log:tail', async (_e, limit?: number) => {
    if (!appLogger) return { ok: false, message: '日志还没初始化', lines: [] };
    const n = Number.isFinite(limit) ? Math.max(1, Math.min(Number(limit), 400)) : 200;
    return { ok: true, lines: appLogger.recent(n), dir: appLogger.dir, file: appLogger.currentFile };
  });

  /** 读当天完整文件：界面上「看更早的记录」用，内存缓冲只有 400 行 */
  ipcMain.handle('log:read', async (_e, limit?: number) => {
    if (!appLogger) return { ok: false, message: '日志还没初始化', lines: [] };
    const n = Number.isFinite(limit) ? Math.max(1, Math.min(Number(limit), 5000)) : 1000;
    return { ok: true, lines: await appLogger.readDay(n) };
  });

  ipcMain.handle('log:openDir', async () => {
    await mkdir(logsDir(), { recursive: true }).catch(() => {});
    await shell.openPath(logsDir());
    return { ok: true };
  });

  /** 清空当天的日志：历史留着，只清今天的噪音；清之前界面已经确认过 */
  ipcMain.handle('log:clear', async () => {
    if (!appLogger) return { ok: false, message: '日志还没初始化' };
    await appLogger.clearToday();
    logInfo('当天日志已清空');
    return { ok: true };
  });

  ipcMain.handle('logs:stats', async () => {
    if (!appLogger) return { ok: true, bytes: 0, files: [], dir: logsDir() };
    return { ok: true, bytes: await appLogger.totalBytes(), files: await appLogger.files(), dir: appLogger.dir };
  });

  /* ---------------- 回收站 ---------------- */

  /**
   * 回收站里存的是「被卸载或覆盖安装的旧模组目录」。
   * 不清会把磁盘吃满：一次覆盖安装就是一份完整副本，装十几个版本就是几百 MB。
   * 但这里不自动删 —— 用户排错时全靠它把装坏的版本捞回来，什么时候清得他说了算。
   */
  ipcMain.handle('trash:list', async () => {
    const dir = trashDir();
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    const items: { name: string; path: string; bytes: number; files: number; at: number }[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const full = join(dir, entry.name);
      const size = await dirSize(full);
      const info = await stat(full).catch(() => null);
      items.push({ name: entry.name, path: full, bytes: size.bytes, files: size.files, at: info?.mtimeMs ?? 0 });
    }
    items.sort((a, b) => b.at - a.at);
    return { ok: true, dir, items, bytes: items.reduce((sum, item) => sum + item.bytes, 0) };
  });

  ipcMain.handle('trash:open', async () => {
    const dir = trashDir();
    await mkdir(dir, { recursive: true }).catch(() => {});
    const result = await shell.openPath(dir);
    return result ? { ok: false, message: `打不开目录：${result}` } : { ok: true, dir };
  });

  /**
   * 清空回收站。带 name 只删那一个，不带就全删。
   * 只删 trash 下的子目录，trash 本身留着 —— 下次卸载还要往里放东西。
   */
  ipcMain.handle('trash:clear', async (_e, name?: string) => {
    const dir = trashDir();
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    const targets = entries.filter((entry) => entry.isDirectory() && (!name || entry.name === name));

    if (name && targets.length === 0) return { ok: false, message: '这个目录已经不在了，刷新一下' };

    let removed = 0;
    let bytes = 0;
    for (const entry of targets) {
      const full = join(dir, entry.name);
      bytes += (await dirSize(full)).bytes;
      try {
        await rm(full, { recursive: true, force: true });
        removed++;
      } catch (err) {
        logWarn('回收站删除失败', { name: entry.name, message: (err as Error).message });
      }
    }
    logInfo('清空回收站', { removed, bytes, one: Boolean(name) });
    return { ok: true, removed, bytes };
  });


  /** 已安装模组的来源（谁的第几个文件），用于发现页判断「已安装 / 重新安装」 */
  ipcMain.handle('mod:sources', async () => {
    const { gamePath } = await loadSettings();
    if (!gamePath) return { ok: false, message: '还没有设置游戏目录', items: [] };

    const dir = modsDir(gamePath);
    let names: string[] = [];
    try {
      names = await readdir(dir);
    } catch {
      return { ok: true, items: [] };
    }

    const items: { folder: string; modId: number; fileId: number | null; version: string | null; installedAt: number }[] = [];
    for (const folder of names) {
      if (folder.startsWith('.')) continue;
      const meta = await readSourceMeta(join(dir, folder));
      if (meta) items.push({ folder, ...meta });
    }
    return { ok: true, items };
  });

  /** 某个模组的所有可下载版本，发现页的下拉列表用它 */
  ipcMain.handle('nexus:files', async (_e, modId: number) => {
    const { apiKey } = await loadSettings();
    if (!apiKey) return { ok: false, message: '先在发现页填 Nexus API Key' };
    if (!Number.isInteger(modId) || modId <= 0) return { ok: false, message: '模组编号不对' };

    const result = await nexusRequest<unknown>(`/games/${DARKTIDE_GAME}/mods/${modId}/files.json`, apiKey);
    if (!result.ok) return { ok: false, message: result.error };
    return { ok: true, files: sortFileList(parseFileList(result.data)) };
  });

  /**
   * 收藏（N 网叫 tracked）。列表接口只给编号，卡片要名字/封面/下载量，
   * 所以按编号补详情：4 个并发，结果按编号缓存 10 分钟——
   * 来回切「全部 / 我的收藏」不该每次都打几十个请求。
   */
  const trackedModCache = new Map<number, { mod: NexusMod; at: number }>();

  async function loadTrackedMods(apiKey: string, ids: number[]): Promise<{ mods: NexusMod[]; missing: number[] }> {
    const now = Date.now();
    const mods: NexusMod[] = [];
    const missing: number[] = [];
    const queue = [...ids];
    const worker = async (): Promise<void> => {
      for (;;) {
        const id = queue.shift();
        if (id === undefined) return;
        const hit = trackedModCache.get(id);
        if (hit && now - hit.at < 10 * 60 * 1000) {
          mods.push(hit.mod);
          continue;
        }
        const result = await nexusRequest<unknown>(`/games/${DARKTIDE_GAME}/mods/${id}.json`, apiKey);
        const mod = result.ok ? parseMod(result.data) : null;
        // 作者删掉或隐藏的收藏取不到详情，跳过就行，不当错误报
        if (!mod) {
          missing.push(id);
          continue;
        }
        trackedModCache.set(id, { mod, at: now });
        mods.push(mod);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    mods.sort((a, b) => b.downloads - a.downloads);
    return { mods, missing };
  }

  /**
   * 收藏列表。withDetails=false 只回编号——发现页一进来就得知道每张卡是否已收藏，
   * 这一趟只花 1 个请求；点开「我的收藏」才需要名字封面。
   */
  ipcMain.handle('nexus:tracked', async (_e, withDetails?: boolean) => {
    const { apiKey } = await loadSettings();
    if (!apiKey) return { ok: false, message: '先在发现页填 Nexus API Key' };

    const list = await nexusTrackedList(apiKey);
    if (!list.ok) return { ok: false, message: list.error };

    // 收藏是账号级的，跨所有游戏，只留暗潮的那部分
    const ids = list.data.filter((ref) => ref.domain === DARKTIDE_GAME).map((ref) => ref.modId);
    if (withDetails === false) return { ok: true, ids };

    const { mods, missing } = await loadTrackedMods(apiKey, ids);
    // ids 用完整收藏：拿不到详情的那几条（作者删了/隐藏了）也是真收藏，
    // 少了它们卡片上的星标会对不上，用户再点一次就成了重复收藏
    return { ok: true, ids, mods, missing };
  });

  /** 加 / 取消收藏；成功就把这条缓存删掉，下次进收藏页重新取真实状态 */
  ipcMain.handle('nexus:track', async (_e, modId: number, tracked: boolean) => {
    const { apiKey } = await loadSettings();
    if (!apiKey) return { ok: false, message: '先在发现页填 Nexus API Key' };
    if (!Number.isInteger(modId) || modId <= 0) return { ok: false, message: '模组编号不对' };

    const result = await nexusSetTracked(apiKey, modId, tracked === true);
    if (!result.ok) return { ok: false, message: result.error };
    trackedModCache.delete(modId);
    return { ok: true, tracked: tracked === true };
  });

  ipcMain.handle('nexus:status', async () => {
    const s = await loadSettings();
    // 没 key 就别把上次的账号名端出去：否则界面上写着「某个账号 · 免费账号」，其实一个请求都发不了
    return { hasKey: Boolean(s.apiKey), account: s.apiKey ? s.account : null };
  });

  /**
   * 批量取模组封面，给「已安装」列表左侧的图标用。
   *
   * 入参是 [{ folder, homepage }]，homepage 来自 info.json。只处理能解析出 modId 的，
   * 解析不出来的（没写链接、链接指向 GitHub）就没有图标，界面退回默认方块。
   * 走缓存，未命中的才问 N 网，所以第二次启动零请求。
   */
  ipcMain.handle('covers:load', async (_e, items: unknown) => {
    if (!Array.isArray(items)) return { ok: false, message: '参数不对' };
    const { apiKey } = await loadSettings();
    const cache = await loadCoverCache();
    const linkCache = await loadModLinks();
    const covers: Record<string, string> = {};
    const pending: { folder: string; modId: number }[] = [];

    for (const raw of items) {
      const item = raw as { folder?: unknown; homepage?: unknown };
      const folder = typeof item?.folder === 'string' ? item.folder : '';
      if (!folder || !isSafeFolderName(folder)) continue;
      // 手动关联优先：渲染层手上的 homepage 可能还是上一次扫盘的结果
      const modId =
        linkCache.get(folder)?.modId ??
        modIdFromHomepage(typeof item?.homepage === 'string' ? item.homepage : null);
      if (!modId) continue;
      const hit = cache.get(String(modId));
      if (hit && Date.now() - hit.at < COVER_TTL_MS) {
        if (hit.url) covers[folder] = hit.url;
        continue;
      }
      pending.push({ folder, modId });
    }

    if (pending.length === 0) return { ok: true, covers };
    if (!apiKey) return { ok: true, covers, message: '没填 Nexus API Key，拿不到封面图' };

    const ids = [...new Set(pending.map((p) => p.modId))];
    const byId = new Map<number, string | null>();
    await mapLimit(ids, 3, async (modId) => {
      const result = await nexusRequest<unknown>(`/games/${DARKTIDE_GAME}/mods/${modId}.json`, apiKey);
      if (!result.ok) return; // 网络失败不写缓存，下次启动再试
      const info = parseModInfo(result.data);
      const url = info?.pictureUrl ?? null;
      byId.set(modId, url);
      cache.set(String(modId), { url, at: Date.now() });
    });
    if (byId.size > 0) scheduleCoverCacheSave();

    for (const item of pending) {
      const url = byId.get(item.modId);
      if (url) covers[item.folder] = url;
    }
    logInfo('加载模组封面', { asked: ids.length, answered: byId.size });
    return { ok: true, covers };
  });

  /**
   * 扫一遍 mods 目录，把「查版本要用到的 modId」和「压根没有 modId 的目录」分出来。
   *
   * 抽出来是因为有两处要用：
   * 1. `updates:check` —— 联网查版本，要 refs；
   * 2. `updates:local` —— 只算「哪些模组没关联 N 网」，不联网、不烧配额。
   *    界面启动和每次扫盘后都靠它把「未关联」标记铺上（issue #2 第 3 条：
   *    这本来就是纯本地信息，没道理非等用户手点一次检查才显示）。
   *
   * only 是「只算这几个目录」，传 null 表示全量；空集合按「一个都不算」处理。
   */
  async function collectVersionRefs(
    dir: string,
    only: Set<string> | null,
  ): Promise<{ refs: VersionRef[]; unlinked: string[] }> {
    const allNames = await readdir(dir).catch(() => [] as string[]);
    const names = only ? allNames.filter((n) => only.has(n.toLowerCase())) : allNames;
    const overrides = await loadModOverrides();
    const refs: VersionRef[] = [];
    /**
     * 没 N 网链接的那些目录名。
     *
     * 只报个数量不够用：界面能说「另有 2 个查不了」，但用户没法知道是哪 2 个，
     * 得像「未登记」那样能直接在列表里定位、再点「编辑」把编号填上。
     */
    const unlinked: string[] = [];
    // 与自动关联保持一致：dmf / base 不是用户装的模组，不能算进「没链接、查不了」
    const coreFolders = new Set(['dmf', 'base']);

    for (const folder of names) {
      if (folder.startsWith('.')) continue;
      if (coreFolders.has(folder.toLowerCase())) continue;
      const modDir = join(dir, folder);
      /**
       * mods 目录里同时还躺着 mod_load_order.txt / .bak 这类文件（DML 就放在这儿）。
       * 不筛掉的话它们会被走模组那套逻辑，读不到 info.json、也没有 N 网链接，
       * 于是被算进「没链接、查不了」—— 用户看到「另有 2 个查不了」，翻遍列表却找不到这两条，
       * 因为列表里只列目录。这不是提示不准，是它们压根不是模组。
       */
      const entry = await stat(modDir).catch(() => null);
      if (!entry?.isDirectory()) continue;
      const info = await readModInfo(modDir);
      const meta = await readSourceMeta(modDir);
      /**
       * 本地版本的三个来源，从可信到次之：手填 > info.json > 安装记录。
       *
       * 安装记录那一档是为了「装完立刻重查」：工具下载安装的包有些没有 info.json，
       * 或者作者在里面写的 version 是旧的，只有 `.forge-source.json` 记得装的是哪个版本。
       * 不带上它，刚升完的模组会被判成「本地没记下版本号」，白白留在列表里。
       */
      const localVersion = overrides.get(folder)?.version ?? info.version ?? meta?.version ?? null;
      // 优先级：用户手动关联 > 安装来源记录 > info.json 里作者写的 N 网链接
      const linked = await linkedModId(folder);
      if (linked) {
        refs.push({ folder, name: folder, modId: linked, version: localVersion });
        continue;
      }
      if (meta) {
        refs.push({ folder, name: folder, modId: meta.modId, version: localVersion });
        continue;
      }
      const modId = modIdFromHomepage(info.homepage);
      if (!modId) {
        unlinked.push(folder);
        continue;
      }
      refs.push({ folder, name: folder, modId, version: localVersion });
    }

    return { refs, unlinked };
  }

  /**
   * 上次全量检查的快照（userData/update-cache.json）。
   *
   * 只存全量结果：局部重查只问刚装的那一两个，用它盖掉整份快照，下次启动就会显示成
   * 「整份列表都查过了」。局部结果合并是渲染层的事，主进程不掺和。
   * 只有「全都查失败」那种情况不写：那是 Key 失效或被限流，把上一份好结果冲掉反而更糟。
   */
  async function readUpdateCacheFile(): Promise<UpdateCache | null> {
    const raw = await readTextFile(updateCacheFile());
    if (!raw) return null;
    try {
      return sanitizeUpdateCache(JSON.parse(raw) as unknown);
    } catch {
      // 文件坏了当没有，下一次检查会重写
      return null;
    }
  }

  async function saveUpdateCacheFile(cache: UpdateCache): Promise<void> {
    await writeFileAtomic(updateCacheFile(), JSON.stringify(cache, null, 2));
  }

  /**
   * 模组更新检查。
   *
   * 来源有两种，优先级从高到低：
   * 1. `.forge-source.json` —— 工具自己从 N 网下载安装时写的，modId 和版本号都是准的；
   * 2. info.json 里的 homepage —— 手动解压进 mods 的模组基本都有这条链接（形如
   *    https://www.nexusmods.com/warhammer40kdarktide/mods/14），从里面解析出 modId，
   *    版本号用 info.json 自己写的。这也解释了一个常见疑问：为什么有的模组能查、有的不能 ——
   *    两样都没有的（作者没写 homepage，或者链接指向 GitHub/论坛）查不了。
   *
   * 用 v1 的 `/mods/{id}.json` 而不是拉 files：一次请求就能拿到版本号，
   * 一屏几十个模组也就是几十个请求，而且这个接口免费账号也能用（不需要高级会员）。
   * 真要点「更新」时再去拉 files，那时候才需要文件编号。
   */
  ipcMain.handle('updates:check', async (event, onlyFolders?: string[]) => {
    const { apiKey, gamePath } = await loadSettings();
    if (!apiKey) return { ok: false, message: '先填 Nexus API Key，版本号得问 N 网要' };
    if (!gamePath) return { ok: false, message: '还没有设置游戏目录' };

    const dir = modsDir(gamePath);
    /**
     * 只查指定目录：装完 / 升级完要立刻核对「这个模组还是不是有新版」。
     * 不传就是全量查。传空数组也算「不查」，避免调用方手滑把整份列表问一遍。
     */
    const only = Array.isArray(onlyFolders) ? new Set(onlyFolders.map((f) => String(f).toLowerCase())) : null;
    // 挑出要问 N 网的那些目录，顺手拿到「没链接、查不了」的清单（纯本地，不联网）
    const { refs, unlinked } = await collectVersionRefs(dir, only);
    const unknown = unlinked.length;

    if (refs.length === 0) {
      const message = only
        ? '这几个模组都没有 N 网链接，查不了版本'
        : unknown > 0
          ? `这 ${unknown} 个模组既不是从 N 网装的，info.json 里也没有 N 网链接，没有依据查版本`
          : 'mods 目录里还没有模组';
      const checkedAt = Date.now();
      /**
       * 「一个都查不了」也是有效结论：这时候反过来要把旧快照清掉，
       * 否则下次启动还会显示上次那些早就没影的「可更新」。
       * 局部重查不动快照 —— 它只对点名的几个目录负责。
       */
      if (!only) await saveUpdateCacheFile({ checkedAt, rows: [], skippedFolders: unlinked, message });
      return {
        ok: true,
        rows: [] as UpdateRow[],
        skipped: unknown,
        skippedFolders: unlinked,
        failed: 0,
        checkedAt,
        partial: Boolean(only),
        message,
      };
    }

    // 同一个 modId 可能对应多个目录（换版本重装留下的），只请求一次
    const ids = [...new Set(refs.map((ref) => ref.modId))];
    const latestByMod = new Map<number, ModInfo | null>();

    /** 一个 modId 对应哪个目录名，进度里报给用户看的 */
    const folderOfId = new Map<number, string>();
    for (const ref of refs) if (!folderOfId.has(ref.modId)) folderOfId.set(ref.modId, ref.folder);

    // 进度事件：几十个请求串下来要好几秒，界面必须知道走到了第几个，否则用户以为点了没反应
    let finished = 0;
    const totalIds = ids.length;
    const report = (label: string, done = finished): void => {
      if (event.sender.isDestroyed()) return;
      event.sender.send('updates:progress', { done, total: totalIds, label });
    };
    report(tm('准备问 N 网', 'Reaching Nexus…'), 0);

    await mapLimit(ids, 3, async (modId) => {
      const result = await nexusRequest<unknown>(`/games/${DARKTIDE_GAME}/mods/${modId}.json`, apiKey);
      const info = result.ok ? parseModInfo(result.data) : null;
      latestByMod.set(modId, info);
      // 这趟已经把封面拿到了，顺手存进封面缓存，省得「加载图标」再问同一个接口
      if (info) rememberCover(modId, info.pictureUrl);
      // 同一个响应里还有名字 / 作者 / 简介：详情补全要的就是这些，别让下一趟再问一遍
      const full = result.ok ? parseModList([result.data])[0] : null;
      if (full) {
        const detail = netDetailFromNexus(full);
        const cache = await loadNetMeta();
        for (const ref of refs) if (ref.modId === modId) cache.set(ref.folder, detail);
        scheduleNetMetaSave();
      }
      finished++;
      report(folderOfId.get(modId) ?? `#${modId}`);
    });

    const rows = planUpdates(refs, latestByMod);
    const failed = ids.filter((id) => latestByMod.get(id) === null).length;
    const updates = pendingUpdates(rows).length;
    logInfo('检查模组更新', { mods: refs.length, requests: ids.length, updates, failed });

    // 全都没查到，多半是 key 失效或被限流，这时候把原因说清楚比给一堆「未知」有用。
    // 这种情况不写快照：把上一份好结果冲成「一片未知」比不更新更糟。
    if (failed === ids.length) {
      return {
        ok: false,
        message: '一个版本都没查到，检查 API Key 或网络（也可能是被 Nexus 限流了）',
        rows,
        skipped: unknown,
        skippedFolders: unlinked,
        checkedAt: Date.now(),
        partial: Boolean(only),
      };
    }
    const checkedAt = Date.now();
    // 全量检查才落快照：下次启动界面先把「可更新 / 未关联」铺回来，不必等联网（issue #2 第 3 条）
    if (!only) await saveUpdateCacheFile({ checkedAt, rows, skippedFolders: unlinked, message: '' });
    return { ok: true, rows, skipped: unknown, skippedFolders: unlinked, failed, updates, checkedAt, partial: Boolean(only) };
  });

  /**
   * 只算「哪些模组没关联 N 网」，不联网、不烧配额。
   *
   * 界面启动扫完盘就调一次，「未关联」标记和筛选计数立刻有数（issue #2 第 3 条）。
   * 判定规则与 `updates:check` 完全一样 —— 两处共用 collectVersionRefs，
   * 不会出现「标记说未关联、检查却说能查」这种自相矛盾。
   */
  ipcMain.handle('updates:local', async () => {
    const { gamePath } = await loadSettings();
    if (!gamePath) return { ok: false, message: '还没有设置游戏目录', unlinked: [] as string[] };
    const { unlinked } = await collectVersionRefs(modsDir(gamePath), null);
    return { ok: true, unlinked };
  });

  /** 上次全量检查的快照；没有就是 null，界面按「还没查过」显示 */
  ipcMain.handle('updates:cache', async () => {
    const cache = await readUpdateCacheFile();
    return { ok: true, cache };
  });

  /**
   * 升级某个模组：拿主文件的最新版交给下载队列。
   * 会员走直链直接下、下完自动安装；免费账号只把文件页打开，由扩展把包接回来（与发现页同一个路子）。
   */
  ipcMain.handle('updates:apply', async (_e, folder: string) => {
    const { apiKey, gamePath } = await loadSettings();
    if (!apiKey) return { ok: false, message: '先填 Nexus API Key' };
    if (!gamePath) return { ok: false, message: '还没有设置游戏目录' };
    if (typeof folder !== 'string' || !isSafeFolderName(folder)) return { ok: false, message: '目录名不对' };

    const target = join(modsDir(gamePath), folder);
    if (!existsSync(target)) return { ok: false, message: `找不到 mods/${folder}，刷新一下列表` };

    const meta = await readSourceMeta(target);
    // 手动关联优先，其次是工具自己下载时写的来源记录，最后才是 info.json 里的 homepage
    let modId = (await linkedModId(folder)) ?? meta?.modId ?? 0;
    if (!modId) {
      const info = await readModInfo(target);
      modId = modIdFromHomepage(info.homepage) ?? 0;
    }
    if (!modId) {
      return { ok: false, message: '这个模组既没有安装来源记录，info.json 里也没有 N 网链接，去网页上自己挑版本' };
    }

    const listed = await nexusRequest<unknown>(`/games/${DARKTIDE_GAME}/mods/${modId}/files.json`, apiKey);
    if (!listed.ok) return { ok: false, message: listed.error };

    const main = pickMainFile(sortFileList(parseFileList(listed.data)));
    if (!main) {
      return { ok: false, message: '作者没挂主文件，去网页上挑一个版本', modPageUrl: modFilePageUrl(modId, null) };
    }

    // 本工具不带下载器：把最新主文件的页面交给浏览器，用户下完再拖进来装
    const url = modFilePageUrl(modId, main.fileId);
    await shell.openExternal(url);
    logInfo('升级模组转交浏览器', { folder, modId, fileId: main.fileId, version: main.version });
    return {
      ok: true,
      opened: true,
      message: `已在浏览器打开 ${main.fileName ?? '最新主文件'} 的下载页，下载完把压缩包拖进本程序即可安装`,
      url,
    };
  });

  // 自动更新：检查 / 下载 / 重启安装都由渲染层点按钮触发，不后台偷跑
  ipcMain.handle('update:state', () => ({ state: currentState(), version: app.getVersion() }));
  ipcMain.handle('update:check', async () => ({ state: await checkForUpdates(), version: app.getVersion() }));
  ipcMain.handle('update:download', async () => ({ state: await downloadUpdate(), version: app.getVersion() }));
  ipcMain.handle('update:install', () => {
    installUpdate();
    return { ok: true };
  });

  /** API Key 的申请入口放在账号设置页，这里只负责把浏览器叫起来 */
  ipcMain.handle('nexus:openKeyPage', async () => {
    await shell.openExternal('https://www.nexusmods.com/users/myaccount?tab=api');
    return { ok: true };
  });

  /** 保存并校验 API Key：校验不过不写入，免得留个坏 key 让后面所有请求都 401 */
  ipcMain.handle('nexus:setKey', async (_e, apiKey: string) => {
    const key = (apiKey ?? '').trim();
    if (!key) return { ok: false, message: 'API Key 是空的' };

    const result = await nexusRequest('/users/validate.json', key);
    if (!result.ok) return { ok: false, message: result.error };

    const user = parseUser(result.data);
    if (!user) return { ok: false, message: '返回里没有账号信息，key 可能不对' };

    const current = await loadSettings();
    await saveSettings({ ...current, apiKey: key, account: { name: user.name, isPremium: user.isPremium } });
    return { ok: true, user };
  });

  /**
   * 退出账号：清掉 key 和缓存的账号名。
   * 不清缓存账号的话，界面上还会显示「已连接 · 某某」，点什么都 401。
   * 只动这两项，模组、分类、翻译缓存都不碰。
   */
  ipcMain.handle('nexus:clearKey', async () => {
    const current = await loadSettings();
    await saveSettings({ ...current, apiKey: '', account: null });
    logInfo('Nexus 账号已退出');
    return { ok: true };
  });

  ipcMain.handle('nexus:mods', async (_e, kind: 'trending' | 'latest', period = '1w') => {
    const { apiKey } = await loadSettings();
    if (!apiKey) return { ok: false, message: '先在发现页填 Nexus API Key' };

    const path =
      kind === 'latest'
        ? `/games/${DARKTIDE_GAME}/mods/latest_added.json`
        : `/games/${DARKTIDE_GAME}/mods/trending.json`;
    const result = await nexusRequest(path, apiKey, {
      params: kind === 'latest' ? {} : { period },
    });
    if (!result.ok) return { ok: false, message: result.error };
    return { ok: true, mods: parseModList(result.data) };
  });

  /**
   * 发现页的列表：走 v2 GraphQL，支持关键词与分页。
   * v1 的 trending/latest 只给固定 10 条，翻不了页也搜不了，留着当「今晚热门」的补充入口。
   */
  ipcMain.handle(
    'nexus:search',
    async (_e, options: { keyword?: string; sort?: ModSortKey; offset?: number; count?: number }) => {
      const { apiKey } = await loadSettings();
      if (!apiKey) return { ok: false, message: '先在发现页填 Nexus API Key' };

      const query = buildModSearchQuery(options);
      const result = await nexusGraphql(query, apiKey);
      if (!result.ok) return { ok: false, message: result.error };
      return {
        ok: true,
        mods: parseModSearch(result.data),
        totalCount: totalCountOf(result.data),
      };
    },
  );

  /** 自定义背景图落在这里；渲染层只拿 data URI（CSP 只放行 self 和 data:，file:// 外链会被拦） */
function backdropFile(): string {
  return join(app.getPath('userData'), 'backdrop.jpg');
}

/** 界面缩放：直接作用在 webContents 上，滚动条、命中区域一起跟着放大，比在渲染层改 CSS zoom 靠谱 */
function applyZoom(scale: number): void {
  const factor = Math.min(1.4, Math.max(0.8, Number.isFinite(scale) ? scale : 1));
  for (const win of BrowserWindow.getAllWindows()) win.webContents.setZoomFactor(factor);
}

// 外观设置：主题 / 背景 / 可见度 / 界面缩放，全部走同一个 patch 入口，谁改谁带字段
  ipcMain.handle('settings:setAppearance', async (_e, patch: AppearancePatch) => {
    const current = await loadSettings();
    const next: Settings = {
      ...current,
      theme: THEMES.includes(patch?.theme as Settings['theme']) ? (patch.theme as Settings['theme']) : current.theme,
      bgMode: BG_MODES.includes(patch?.bgMode as Settings['bgMode']) ? (patch.bgMode as Settings['bgMode']) : current.bgMode,
      bgImage: typeof patch?.bgImage === 'string' ? patch.bgImage : current.bgImage,
      bgOpacity:
        typeof patch?.bgOpacity === 'number' && Number.isFinite(patch.bgOpacity)
          ? Math.min(100, Math.max(0, Math.round(patch.bgOpacity)))
          : current.bgOpacity,
      uiScale:
        typeof patch?.uiScale === 'number' && Number.isFinite(patch.uiScale)
          ? Math.min(1.4, Math.max(0.8, Math.round(patch.uiScale * 100) / 100))
          : current.uiScale,
    };
    await saveSettings(next);
    // 缩放由主进程直接作用在 webContents 上：比在渲染层改 zoom 更稳，重开窗口也能按存下来的值恢复
    if (next.uiScale !== current.uiScale) applyZoom(next.uiScale);
    return { ok: true, settings: next };
  });

  /** 下载完成后的自动化开关：自动安装 / 自动启用 / 启动时自动查更新 / 自动检查规则包 */
  ipcMain.handle(
    'settings:setAutomation',
    async (
      _e,
      patch: {
        autoInstall?: boolean;
        autoEnable?: boolean;
        checkUpdateOnStart?: boolean;
        rulesAutoUpdate?: boolean;
      },
    ) => {
      const current = await loadSettings();
      const next = {
        ...current,
        autoInstall: typeof patch?.autoInstall === 'boolean' ? patch.autoInstall : current.autoInstall,
        autoEnable: typeof patch?.autoEnable === 'boolean' ? patch.autoEnable : current.autoEnable,
        checkUpdateOnStart:
          typeof patch?.checkUpdateOnStart === 'boolean' ? patch.checkUpdateOnStart : current.checkUpdateOnStart,
        rulesAutoUpdate:
          typeof patch?.rulesAutoUpdate === 'boolean' ? patch.rulesAutoUpdate : current.rulesAutoUpdate,
      };
      await saveSettings(next);
      return { ok: true, settings: next };
    },
  );

  /**
   * 窗口与启动：关闭行为、开机自启。
   * 改完立刻同步到内存标记与系统注册表，不等下次启动。
   */
  ipcMain.handle('settings:setDesktop', async (_e, patch: { trayOnClose?: boolean; autoLaunch?: boolean }) => {
    const current = await loadSettings();
    const next: Settings = {
      ...current,
      trayOnClose: typeof patch?.trayOnClose === 'boolean' ? patch.trayOnClose : current.trayOnClose,
      autoLaunch: typeof patch?.autoLaunch === 'boolean' ? patch.autoLaunch : current.autoLaunch,
    };
    await saveSettings(next);

    trayOnCloseFlag = next.trayOnClose;
    if (next.trayOnClose) createTray();
    else if (tray && !BrowserWindow.getAllWindows().some((w) => w.isVisible())) {
      // 关掉托盘模式时如果窗口正藏着，先放出来，否则用户找不到界面
      showMainWindow();
    }
    applyAutoLaunch(next.autoLaunch);

    logInfo('窗口与启动设置', { trayOnClose: next.trayOnClose, autoLaunch: next.autoLaunch });
    return { ok: true, settings: next, packaged: app.isPackaged };
  });

  /**
   * 纯界面偏好：通知位置、启动时恢复上次页面。
   * 这两个都不影响任何文件，改完存盘即可，不需要重启也不需要通知其它模块。
   */
  ipcMain.handle(
    'settings:setPrefs',
    async (
      _e,
      patch: {
        toastPos?: Settings['toastPos'];
        restoreLastView?: boolean;
        onboarded?: boolean;
        language?: Settings['language'];
        skipLauncher?: boolean;
      },
    ) => {
      const current = await loadSettings();
      const next: Settings = {
        ...current,
        toastPos: ['br', 'bl', 'tr', 'tl'].includes(patch?.toastPos as string)
          ? (patch.toastPos as Settings['toastPos'])
          : current.toastPos,
        restoreLastView:
          typeof patch?.restoreLastView === 'boolean' ? patch.restoreLastView : current.restoreLastView,
        // 只允许置为 true：引导「看过」是一次性事实，不需要在界面上再关回去
        onboarded: patch?.onboarded === true ? true : current.onboarded,
        language: ['auto', 'zh', 'en'].includes(patch?.language as string)
          ? (patch.language as Settings['language'])
          : (current.language ?? 'auto'),
        skipLauncher: typeof patch?.skipLauncher === 'boolean' ? patch.skipLauncher : current.skipLauncher === true,
      };
      await saveSettings(next);
      // 语言切换要立刻影响托盘菜单和之后弹出的确认框，所以这里同步一次
      setMainLang(next.language);
      applyTrayMenu();
      return { ok: true, settings: next };
    },
  );

  /**
   * 磁盘容量：只读统计，用来在设置里画那条占用条。
   * 按游戏目录所在的盘算（mods 就装在那里），没设目录时退回配置目录所在的盘。
   * statfs 拿不到（网络盘、权限不足）就返回 ok:false，界面上整块不显示，而不是画一个 0 GB。
   */
  ipcMain.handle('system:diskUsage', async () => {
    const current = await loadSettings();
    const root =
      current.gamePath && existsSync(current.gamePath) ? current.gamePath : app.getPath('userData');
    const info = await statfs(root).catch(() => null);
    if (!info) return { ok: false };
    const total = Number(info.blocks) * Number(info.bsize);
    const free = Number(info.bavail) * Number(info.bsize);
    if (!Number.isFinite(total) || total <= 0) return { ok: false };
    // "D:\\" → "D:"；basename('D:\\') 是空串，所以直接去掉尾部分隔符
    const drive = parse(root).root.replace(/[\\/]+$/, '') || root;
    return { ok: true, root, drive, total, free };
  });

  /** 关于本机：版本与环境。只暴露版本号、路径这类非敏感信息，不带任何令牌 */
  ipcMain.handle('system:info', async () => ({
    appVersion: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: `${platform()} ${release()}`,
    arch: process.arch,
    userData: app.getPath('userData'),
    logs: logsDir(),
    packaged: app.isPackaged,
  }));

  /* ---------- 分类缓存清理 ---------- */

  ipcMain.handle('caches:stats', async () => {
    try {
      const items = await Promise.all(CACHE_CLEANUP_KINDS.map((kind) => statCacheKind(kind)));
      return {
        ok: true,
        items,
        totalBytes: items.reduce((sum, item) => sum + item.bytes, 0),
        dir: app.getPath('userData'),
      };
    } catch (err) {
      return { ok: false, message: describeError(err), items: [], totalBytes: 0 };
    }
  });

  ipcMain.handle('caches:clean', async (_e, rawKinds: unknown) => {
    const kinds = normalizeCacheCleanupKinds(rawKinds);
    if (kinds.length === 0) {
      return { ok: false, message: '请选择要清理的缓存类型', cleared: [], failed: [], freedBytes: 0, removedFiles: 0 };
    }
    const cleared: { id: CacheCleanupKind; files: number; bytes: number }[] = [];
    const failed: { id: CacheCleanupKind; message: string }[] = [];
    for (const id of kinds) {
      try {
        const result = await clearCacheKind(id);
        cleared.push({ id, ...result });
      } catch (err) {
        const message = describeError(err);
        failed.push({ id, message });
        logWarn('清理缓存类型失败', { kind: id, error: message });
      }
    }
    const freedBytes = cleared.reduce((sum, item) => sum + item.bytes, 0);
    const removedFiles = cleared.reduce((sum, item) => sum + item.files, 0);
    logInfo('清理缓存', {
      kinds: cleared.map((item) => item.id),
      freedBytes,
      removedFiles,
      failed: failed.map((item) => item.id),
    });
    // 日志有 400ms 缓冲：清完日志立刻落一条新记录，再等落盘，
    // 否则界面紧接着回来统计会把刚生成的日志算成 0。
    if (appLogger) await appLogger.flush();
    return { ok: failed.length === 0, cleared, failed, freedBytes, removedFiles };
  });
}

/* ---------- 托盘与开机自启 ---------- */

let tray: Tray | null = null;
/** 从托盘菜单点「退出」时置位：close 事件看到它才真的放行 */
let quittingFromTray = false;
/**
 * 「关闭时收进托盘」的当前值。close 事件是同步的，不能在里面 await 读配置，
 * 所以启动时与每次改设置时同步到这个变量。
 */
let trayOnCloseFlag = false;

function trayIconPath(): string {
  // 开发时读源码目录；打包后图标由 extraResources 放到 resources/build 下
  return app.isPackaged
    ? join(process.resourcesPath, 'build', 'icon.png')
    : join(__dirname, '../../build/icon.png');
}

function showMainWindow(): void {
  const win = BrowserWindow.getAllWindows()[0] ?? createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function createTray(): void {
  if (tray) return;
  const src = trayIconPath();
  // 图标缺失不该让整个应用起不来：拿空图标顶上，托盘项仍然可用
  const image = existsSync(src)
    ? nativeImage.createFromPath(src).resize({ width: 16, height: 16 })
    : nativeImage.createEmpty();
  try {
    tray = new Tray(image);
  } catch (err) {
    logWarn('托盘创建失败', { error: (err as Error).message });
    tray = null;
    return;
  }
  tray.setToolTip('Darktide Forge');
  applyTrayMenu();
  tray.on('click', () => showMainWindow());
  tray.on('double-click', () => showMainWindow());
  logInfo('托盘就绪', { icon: existsSync(src) ? src : '缺图标，用空图标顶上' });
}

/**
 * 托盘右键菜单的文字跟当前语言走。
 * 单独抽出来是因为切换语言时要把菜单重建一遍 —— 否则要重启才生效。
 */
function applyTrayMenu(): void {
  if (!tray) return;
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: tm('显示主界面', 'Show window'), click: () => showMainWindow() },
      { label: tm('打开日志目录', 'Open log folder'), click: () => void shell.openPath(logsDir()) },
      { type: 'separator' },
      {
        label: tm('退出', 'Quit'),
        click: () => {
          quittingFromTray = true;
          app.quit();
        },
      },
    ]),
  );
}

/**
 * 开机自启只对打包版有意义：开发模式下 setLoginItemSettings 会把 electron.exe 写进注册表，
 * 用户重启后看到的是一个命令行窗口，反而添乱。
 */
function applyAutoLaunch(enabled: boolean): void {
  if (!app.isPackaged) return;
  try {
    app.setLoginItemSettings({ openAtLogin: enabled, args: ['--hidden'] });
  } catch (err) {
    logWarn('设置开机自启失败', { error: (err as Error).message });
  }
}

// 任何来源的退出（托盘菜单、系统关机、更新安装）都要放行 close，否则窗口关不掉
app.on('before-quit', () => {
  quittingFromTray = true;
});

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1180,
    minHeight: 720,
    backgroundColor: '#0d0f12',
    show: false,
    title: 'Darktide Forge',
    // 开发时任务栏走这里；打包后由 exe 内嵌的图标接管（build/icon.ico），
    // 所以只在未打包时指到源码目录里的 png，免得打包后路径不存在报错
    ...(app.isPackaged ? {} : { icon: join(__dirname, '../../build/icon.png') }),
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      // ESM 形式的 preload 在 sandbox 下无法执行；隔离等级仍然靠 contextIsolation + 无 nodeIntegration 保证
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      // 界面里不用 <webview>，显式关掉，避免以后有人加进来时默认带着 Node 能力
      webviewTag: false,
    },
  });

  /**
   * 新窗口一律不许开。
   *
   * 页面里任何 http/https 链接本来该走系统浏览器，但 `window.open` 在 Electron 里
   * 默认会造一个继承 webPreferences 的新 BrowserWindow —— 等于给了本地页面一个
   * 没有地址栏、无法关闭的窗口。这里统一改成「外部链接交给系统浏览器」，
   * 其余协议（file:、javascript:、nxm: 等）直接拒绝。
   */
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });

  /**
   * 拦截导航：应用只应该是本地页面（file:// 或开发服务器的 localhost）。
   * 若渲染进程因为某种原因要跳去外站，挡下来并交给系统浏览器，
   * 防止用户在一个「看起来像本应用」的页面里输入 API Key。
   */
  win.webContents.on('will-navigate', (event, url) => {
    const current = win.webContents.getURL();
    const devServer = process.env['ELECTRON_RENDERER_URL'];
    const isLocal = url.startsWith('file://') || (devServer ? url.startsWith(devServer) : false);
    if (isLocal) return;
    event.preventDefault();
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    else logWarn('拦截了非本地导航', { from: current.slice(0, 80), to: url.slice(0, 80) });
  });

  win.once('ready-to-show', () => {
    // 开机自启带着 --hidden 进来时先不露脸，留在托盘里
    if (process.argv.includes('--hidden') && trayOnCloseFlag) return;
    win.show();
  });

  // 有下载在跑时用户常常随手关窗：按设置收进托盘而不是连下载一起杀掉
  win.on('close', (event) => {
    if (quittingFromTray || !trayOnCloseFlag) return;
    event.preventDefault();
    win.hide();
    try {
      tray?.displayBalloon({ title: 'Darktide Forge', content: '已收进托盘，双击图标回来' });
    } catch {
      // 有些系统关掉了通知，气泡失败不影响主流程
    }
  });

  if (process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'));
  }
  return win;
}

/**
 * 单实例锁：nxm:// 被点开时系统会再起一个进程，必须把链接转交给已有窗口，
 * 否则会出现两个界面同时读写同一个 mods 目录 —— 顺序文件会互相覆盖。
 */
const isPrimaryInstance = app.requestSingleInstanceLock();
if (!isPrimaryInstance) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const url = findNxmArg(argv);
    if (url) void acceptNxmLink(url);

    const win = BrowserWindow.getAllWindows()[0];
    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
  });
}

app.whenReady().then(async () => {
  if (!isPrimaryInstance) return;

  // 日志器要在这里建：它依赖 app.getPath('userData')，太早调用拿不到真实路径
  appLogger = new Logger(logsDir());
  logInfo('应用启动', {
    version: app.getVersion(),
    packaged: app.isPackaged,
    platform: `${process.platform} ${process.arch}`,
    electron: process.versions.electron,
  });

  // 默认菜单是英文的 File/Edit/View…，对中文界面是噪音；快捷键保留在界面按钮上
  Menu.setApplicationMenu(null);
  // 7z / rar 解包工具：内置 7za 随包走，找不到就退回系统装的 7-Zip / UnRAR
  configureSevenZip(sevenZipDir());
  registerIpc();

  // 先把设置读出来：托盘开关、开机自启、启动隐藏都依赖它，createWindow 前必须就绪
  const bootSettings = await loadSettings();
  trayOnCloseFlag = bootSettings.trayOnClose;
  applyAutoLaunch(bootSettings.autoLaunch);
  if (bootSettings.trayOnClose) createTray();

  const win = createWindow();
  // 离线模型的下载/加载进度推到界面。用广播而不是只发给 win：
  // 用户可能已经把它收进托盘、又重开一个窗口
  onOfflineStatusChange((status) => {
    for (const target of BrowserWindow.getAllWindows()) {
      if (!target.isDestroyed()) target.webContents.send('translate:offlineProgress', status);
    }
  });
  // 上次调过的界面缩放，重开也要还原（存在 settings.json 里）
  void loadSettings().then((s) => {
    if (s.uiScale && s.uiScale !== 1) win.webContents.setZoomFactor(s.uiScale);
  });
  initUpdater();
  // 装完启动后静默看一眼有没有新版，命中了只在界面上出个小提示，不弹窗
  if (app.isPackaged) void checkForUpdates();

  // 打包后由协议拉起进程时，链接就在启动参数里
  const startupNxm = findNxmArg(process.argv);
  if (startupNxm) {
    win.webContents.once('did-finish-load', () => void acceptNxmLink(startupNxm));
  }

  // 冒烟测试：无界面环境或 CI 里验证「主进程能起、页面能加载、preload 能通」
  if (process.argv.includes('--smoke-test')) {
    win.webContents.once('did-finish-load', async () => {
      const result = await win.webContents.executeJavaScript('window.api ? "api-ok" : "api-missing"');
      console.log(`SMOKE_${result}`);

      // 系统级拖放没法用脚本模拟，但「路径 → 体检结果」这段能在真运行时验证：
      // 设了 FORGE_SMOKE_ZIP（多个用 ; 分隔）就当成拖进来的包走一遍（只读，不落盘）
      const zip = process.env['FORGE_SMOKE_ZIP'];
      if (zip) {
        const paths = zip.split(';');
        const drop = await win.webContents.executeJavaScript(
          `window.api.planBatch(${JSON.stringify(paths)})`,
        ) as { ok?: boolean; items?: { modRoot?: string; fileCount?: number }[]; message?: string };
        const installed = (drop?.items ?? []).map((i) => `${i.modRoot}:${i.fileCount}`).join(',');
        console.log(drop?.ok ? `SMOKE_BATCH_ok:${drop.items?.length}:${installed}` : `SMOKE_BATCH_fail:${drop?.message ?? 'unknown'}`);
      }

      // nxm 链路：不起真浏览器，直接把一条链接喂给解析 + 入队逻辑
      const nxm = process.env['FORGE_SMOKE_NXM'];
      if (nxm) {
        const accepted = await acceptNxmLink(nxm);
        console.log(accepted.ok ? `SMOKE_NXM_ok:${accepted.item?.modId}:${accepted.item?.fileId}` : `SMOKE_NXM_fail:${accepted.message}`);
        const list = await loadPending();
        console.log(`SMOKE_NXM_queued:${list.length}`);
        await savePending([]);
      }

      app.quit();
    });
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

/**
 * 主进程的兜底记录。
 *
 * 不加 handler 的话，未捕获异常只会打到控制台 —— 打包后的程序没有控制台，等于什么都没留下。
 * 这里记完日志不主动退出：Electron 遇到这两种情况本来也不会立刻死，
 * 让用户能在「诊断」页看到原因，比直接闪退更有用。
 */
process.on('uncaughtException', (err) => {
  logError('主进程未捕获异常', { message: err.message, stack: (err.stack ?? '').split('\n').slice(0, 6).join(' | ') });
  void appLogger?.flush();
});

process.on('unhandledRejection', (reason) => {
  const text = reason instanceof Error ? reason.message : String(reason);
  logError('未处理的 Promise 拒绝', { message: text });
});

