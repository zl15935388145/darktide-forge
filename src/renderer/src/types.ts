/** 渲染进程侧的共享类型：字段与主进程返回保持一一对应，改一处要同步另一边 */

// 离线模型的状态定义在 core：主进程与渲染层共用同一份，免得字段名对不上
import type { OfflineStatus } from '../../core/offlineTranslate.ts';
import type { UpdateCache } from '../../core/updateCache.ts';

export type { OfflineStatus, UpdateCache };

export interface InstalledMod {
  folder: string;
  path: string;
  name: string;
  version: string | null;
  author: string | null;
  /** info.json 里的简介与主页，作者没写就是 null */
  description: string | null;
  homepage: string | null;
  hasModFile: boolean;
  fileCount: number;
  bytes: number;
  enabled: boolean;
  orderIndex: number | null;
  /** .mod 里声明的依赖（AML 约定）；没写就是空数组 */
  requires: string[];
  loadAfter: string[];
  loadBefore: string[];
  /** name 是从哪来的；folder 表示作者没写名字、拿目录名顶的，N 网的名字可以替换它 */
  nameSource?: 'info' | 'mod' | 'folder';
  /** 哪些字段是用户手填的（name / version / author / description） */
  overridden?: string[];
  /** 被手填盖住的原值，编辑弹窗里摆出来给用户对照 */
  origin?: { name?: string | null; version?: string | null; author?: string | null; description?: string | null };
  /** 哪些字段是拿最后填的 N 网链接补上来的；界面标「N 网」，不冒充作者原文 */
  fromNet?: string[];
}

/** 一条 N 网详情，与主进程 nexus-meta.json 的缓存条目对应 */
export interface ModNetDetail {
  modId: number;
  name: string | null;
  author: string | null;
  summary: string | null;
  version: string | null;
  pictureUrl: string | null;
  at: number;
}

/** 依赖体检的一条结果，与 core/deps.ts 的 checkDependencies 对应 */
export interface DepProblem {
  level: 'error' | 'warn';
  code: 'missing-require' | 'disabled-require' | 'order-violation' | 'load-after-missing' | 'require-cycle';
  mod: string;
  dep: string;
  message: string;
}

export interface OrderIssue {
  level: 'error' | 'warn';
  code: 'duplicate' | 'missing-folder' | 'unlisted-folder' | 'reserved-folder' | 'order-violation';
  message: string;
  name: string;
  line?: number;
  /** duplicate 时那条重复项最早出现的行号，界面上按语言重拼文案用 */
  firstLine?: number;
  /** order-violation 时指向那个该排在前面的依赖，用来算「挪到谁后面」 */
  dep?: string;
}

export interface OrderEntry {
  line: number;
  kind: 'blank' | 'comment' | 'mod';
  name: string;
  enabled: boolean;
  raw: string;
}

export interface GameProbe {
  ok: boolean;
  modsDir: string;
  hasDml: boolean;
  hasDmf: boolean;
  hasToggleScript: boolean;
  /** 当前是否已打补丁：看 bundle_database.data.bak 在不在 */
  hasBundlePatch: boolean;
  /** DML 自带的补丁素材（bundle/*.patch_999）：不在就打不了补丁 */
  hasPatchFile: boolean;
  missing: string[];
}

export interface Settings {
  gamePath: string;
  theme: 'dark' | 'light' | 'deep' | 'tundra' | 'dusk' | 'sand';
  /** 背景模式：none 纯色底；四个内置壁纸名；custom 用下面 bgImage 指的自选图片 */
  bgMode: 'none' | 'vermilion' | 'ash' | 'gilt' | 'void' | 'custom';
  /** 自定义壁纸的本地绝对路径，仅 bgMode === 'custom' 时有意义 */
  bgImage: string;
  /** 背景可见度 0-100：越大壁纸越清楚，0 等于纯色底 */
  bgOpacity: number;
  /** 界面缩放倍数，1 = 100%，按屏幕放不下时可以调小 */
  uiScale: number;
  apiKey: string;
  account: { name: string; isPremium: boolean } | null;
  /** 下载完直接装进 mods/ */
  autoInstall: boolean;
  /** 自动装完是否写进加载顺序并启用（关掉＝写 `--` 前缀行，装上但停用） */
  autoEnable: boolean;
  /** 启动 6 秒后静默查一遍模组更新；关掉就只有点「检查更新」才查，省 Nexus 配额 */
  checkUpdateOnStart: boolean;
  /** 启动 / 游戏更新 / 满 24 小时自动检查社区规则包 */
  rulesAutoUpdate: boolean;
  /**
   * 翻译：engine 决定走离线模型还是有道智云。
   * 密钥只存本机，enabled 控制详情里要不要出现「译成中文」，names 控制列表里要不要跟中文名。
   */
  translate: { appKey: string; appSecret: string; enabled: boolean; names: boolean; engine: 'offline' | 'youdao' };
  /** 点关闭只收进托盘，下载队列继续跑 */
  trayOnClose: boolean;
  /** 开机自启（仅打包版真正生效） */
  autoLaunch: boolean;
  /** 跳过游戏启动器：勾上后启动按钮直接起 exe；不改游戏本体 */
  skipLauncher: boolean;
  /** 通知气泡从哪个角出现：br 右下（默认）/ bl 左下 / tr 右上 / tl 左上 */
  toastPos: 'br' | 'bl' | 'tr' | 'tl';
  /** 启动时回到上次停留的页面；关掉就固定从「已安装」进入 */
  restoreLastView: boolean;
  /** 新手引导是否看过（跳过也算）；只决定首次启动要不要自动弹 */
  onboarded: boolean;
  /** 界面语言：auto 跟随系统，zh 简体中文，en English */
  language: 'auto' | 'zh' | 'en';
}

/** 自动安装完成后主进程推过来的结果，界面拿它弹提示并刷新列表 */
export interface AutoInstalledPayload {
  taskId: string;
  modName: string;
  ok: boolean;
  modRoot: string | null;
  enabled: boolean;
  message: string | null;
}

/** 自动补全搜过、但 N 网没有匹配结果的目录（主进程落盘，重启后仍在） */
export interface LinkMiss {
  folder: string;
  keyword: string;
  at: number;
}

/**
 * 装完「按名字自动认领 N 网编号」的结果。
 * linked 是唯一命中、已写进 mod-links.json 的；ambiguous 是搜到多条、故意留空的；
 * noResult 是搜过但 N 网没有匹配结果的。
 */
export interface AutoLinkSummary {
  ok: boolean;
  message: string;
  linked: { folder: string; modId: number; name: string }[];
  ambiguous: { folder: string; total: number }[];
  noResult: LinkMiss[];
  skipped: number;
  failed: number;
}

/** 「去挑」里的一行候选：够分辨就行，不下载任何东西 */
export interface LinkCandidate {
  modId: number;
  name: string;
  author: string | null;
  /** N 网简介；点「关联」时直接写进详情缓存，省掉再按编号查一次 */
  summary: string | null;
  version: string | null;
  downloads: number;
  updatedAt: string | null;
  /** 这个编号已经绑在哪个目录上了（没绑是 null） */
  usedBy: string | null;
  /** N 网封面地址（搜索接口自带），没图是 null */
  pictureUrl: string | null;
}

/** 点「关联」时把选中候选自带的搜索数据交给主进程，直接当详情/封面缓存种子 */
export type LinkCandidateSeed = Pick<
  LinkCandidate,
  'modId' | 'name' | 'author' | 'summary' | 'version' | 'pictureUrl'
>;

/** 待挑清单里的一行 */
export interface PendingPick {
  folder: string;
  total: number;
}

/** Nexus 榜单里的一条模组 */
export interface NexusMod {
  id: number;
  name: string;
  author: string | null;
  summary: string | null;
  version: string | null;
  pictureUrl: string | null;
  downloads: number;
  endorsements: number;
  updatedAt: string | null;
  pageUrl: string;
}

/** 某个模组的一个可下载文件（卡片下拉里的每一行） */
export interface NexusFile {
  fileId: number;
  name: string;
  version: string | null;
  category: string | null;
  fileName: string;
  sizeKb: number;
  uploadedAt: string | null;
}

/** 已安装模组的来源记录，用来点亮「已安装」 */
export interface ModSource {
  folder: string;
  modId: number;
  fileId: number | null;
  version: string | null;
  installedAt: number;
}

/** 从浏览器 nxm:// 链接进来的待安装请求 */
export interface PendingNxm {
  id: string;
  modId: number;
  fileId: number | null;
  key: string | null;
  expires: number | null;
  receivedAt: number;
  url: string;
}

/** 安装前体检结果：界面据此决定「能不能装」和要提示什么 */
export interface InstallPreview {
  ok: boolean;
  message?: string;
  archivePath?: string;
  archiveName?: string;
  /** 这一项是压缩包、文件夹，还是 Mod Loader（后者要装到游戏根目录，不进 mods） */
  kind?: 'archive' | 'folder' | 'modLoader';
  canInstall?: boolean;
  modRoot?: string;
  fileCount?: number;
  totalBytes?: number;
  hasModFile?: boolean;
  wrapper?: string | null;
  sampleFiles?: string[];
  moreFiles?: number;
  warnings?: string[];
  unsafe?: string[];
  targetExists?: boolean;
  /** 拖拽安装时被拒绝的其他文件（7z、文件夹等） */
  droppedRejected?: string[];
  /** 一次拖了多个 zip 时被忽略的个数 */
  droppedIgnored?: number;
}

export interface InstallResult {
  archivePath: string;
  name: string;
  /** 这次装的是压缩包还是文件夹 */
  kind?: 'archive' | 'folder';
  ok: boolean;
  error?: string;
  modRoot?: string;
  written?: number;
  bytes?: number;
  backupPath?: string | null;
  ordered?: boolean;
}

/** Mod Loader 安装结果：落点是游戏根目录，所以没有 modRoot / 顺序登记 */
export interface LoaderInstallResult {
  name: string;
  ok: boolean;
  written?: number;
  replaced?: number;
  same?: number;
  keptOrderFile?: boolean;
  backupDir?: string | null;
  error?: string;
}

/** 批量体检返回：items 与 archived 的一一对应，rejected 是同批里被拒的非 zip */
export interface PlanBatchResponse {
  ok: boolean;
  message?: string;
  items: InstallPreview[];
  rejected: { path: string; reason: string }[];
}

export interface ScanResult {
  ok: boolean;
  mods?: InstalledMod[];
  issues?: OrderIssue[];
  /** 依赖体检结果；老版本主进程没有这个字段，界面按空数组兜底 */
  depProblems?: DepProblem[];
  orderExists?: boolean;
  message?: string;
}

/** 诊断结果，与 core/diagnose.ts 的 DiagnoseItem 一一对应 */
export type DiagnoseStatus = 'ok' | 'warn' | 'error' | 'info';

export type DiagnoseGroup = 'game' | 'mods' | 'account' | 'app';

/**
 * 诊断项旁边那颗按钮要做什么。
 *
 * 与 core/diagnose.ts 的 DiagnoseAction 一一对应：这里只描述意图，
 * 到底调 IPC 还是切页，由 App.vue 的 runDiagnoseAction 决定。
 */
export type DiagnoseAction =
  | { kind: 'pick-game'; label: string; key?: string }
  | { kind: 'create-mods-dir'; label: string; key?: string }
  | { kind: 'enable-mod'; label: string; folder: string; key?: string }
  | { kind: 'open-mod-page'; label: string; modId: number; key?: string }
  | { kind: 'open-game-folder'; label: string; key?: string }
  | { kind: 'repair-order'; label: string; task: 'missing' | 'unlisted' | 'create' | 'reserved'; key?: string }
  | { kind: 'goto'; label: string; view: 'order' | 'browse' | 'installed' | 'diag' | 'settings' | 'translate'; key?: string };

export interface DiagnoseItem {
  id: string;
  group: DiagnoseGroup;
  status: DiagnoseStatus;
  title: string;
  detail: string;
  fix?: string;
  /** 能就地修或能跳过去的，给一个按钮；纯陈述的项没有 */
  action?: DiagnoseAction;
  /** 文案键（diag.items 下的分支名）与插值参数；词典里没有时界面回落上面的中文原文 */
  key?: string;
  params?: Record<string, string | number>;
}

export interface DiagnoseResponse {
  ok: boolean;
  message?: string;
  items?: DiagnoseItem[];
  counts?: Record<DiagnoseStatus, number>;
  headline?: string;
  headlineKey?: string;
  headlineParams?: Record<string, string | number>;
}

/** 外部模组数据库（Servo-Modquisitor 的 mod_database.json）导入状态 */
export interface ModDbEntry {
  folder: string;
  name: string;
  zh: string;
  author: string;
  category: string;
  url: string;
}

export interface ModDbStatus {
  ok: boolean;
  message?: string;
  /** 是否已经导入过 */
  imported?: boolean;
  count: number;
  withZh: number;
  version: string;
  importedAt: number;
  source: string;
  entries?: ModDbEntry[];
}

/** 社区规则包状态：导没导入、版本、各类条目数、上次检查时间（对应主进程 rulesStatusOf） */
export interface RulesStatus {
  ok: boolean;
  message?: string;
  /** 是否已经导入过本机规则包 */
  imported: boolean;
  /** 规则表版本；没导入时是空串 */
  version: string;
  importedAt: number;
  /** 导入来源（上游在线更新时为 Servo-Modquisitor，手动导入时为文件名） */
  source: string;
  counts: { obsolete: number; mandatory: number; orderRules: number; conflicts: number; dependencies: number };
  /** 上次成功检查上游的时间；0 表示还没查过 */
  lastCheckedAt: number;
  /** 上次查到的上游版本 */
  latestVersion: string;
  /** 上游是否已有比本机更新的版本还没装上 */
  updateAvailable: boolean;
}

/** 规则包检查更新结果（对应主进程 rules:checkUpdate） */
export interface RulesCheckUpdateResult {
  ok: boolean;
  /** 自动检查被开关或 24h / 游戏指纹节流挡住，没有发请求 */
  skipped?: boolean;
  /** 这次确实写入了新规则 */
  updated?: boolean;
  /** 查过且本地已经是最新 */
  upToDate?: boolean;
  previousVersion?: string;
  message?: string;
  status: RulesStatus;
}

/** 一条互斥冲突：两个模组都装着且都启用 */
export interface RuleConflict {
  a: string;
  b: string;
  text: string;
}

/** 社区规则检查结果（对应 core/modRules.ts 的 ruleFindings） */
export interface RuleFindings {
  ok: boolean;
  message?: string;
  /** 规则包有没有导入；false 时下面是空结果，界面要显示导入入口而不是「检查通过」 */
  rulesLoaded?: boolean;
  version: string;
  /** 规则表里登记了多少个过时模组（用来告诉用户「表有多大」） */
  obsoleteTotal?: number;
  conflictTotal?: number;
  /** 已安装且被标记过时的目录名 */
  obsolete: string[];
  /** 必须排最前、但被排到后面的 */
  mandatoryNotFirst: string[];
  /** 必须排最前的那串名字（按规则表顺序，dmf 在第一位） */
  mandatoryHead?: string[];
  /** 规则要求必须装、但没装的 */
  missingRequired: { required: string; url: string; usedBy: string[] }[];
  conflicts: RuleConflict[];
}

/** 日志页的一行；at 是 ISO 时间，界面按本地时区显示 */
export interface LogLine {
  at: string;
  level: 'debug' | 'info' | 'warn' | 'error';
  text: string;
}

/** 更新检查的一行：本地版本 vs N 网版本，与 core/updates.ts 的 UpdateRow 对应 */
export type UpdateKind = 'update' | 'current' | 'unknown';

export interface ModUpdateRow {
  folder: string;
  name: string;
  modId: number;
  version: string | null;
  latest: string | null;
  kind: UpdateKind;
  /** unknown 的原因码，界面自己翻译；null 表示没什么要说的 */
  noteCode: 'missingOnNexus' | 'noLocalVersion' | null;
  updatedAt: string | null;
}

/** 回收站里的一个旧版本目录 */
export interface TrashItem {
  name: string;
  path: string;
  bytes: number;
  files: number;
  /** 目录最后修改时间（毫秒），界面换算成年月日 */
  at: number;
}

/** 自动更新状态，与主进程 updater.ts 的判别联合一一对应 */
export type UpdateState =
  | { status: 'dev' }
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'latest'; version: string }
  | { status: 'available'; version: string; notes: string }
  | { status: 'downloading'; percent: number }
  | { status: 'ready'; version: string }
  | { status: 'error'; message: string };

/** 分类缓存清理的类型 id（与 core/cacheCleanup.ts 白名单一一对应） */
export type CacheCleanupKind = 'translation' | 'covers' | 'nexusMeta' | 'updates' | 'autoLink' | 'logs';

export interface CacheStatsItem {
  id: CacheCleanupKind;
  bytes: number;
  files: number;
}

export interface CacheStatsResponse {
  ok: boolean;
  message?: string;
  items: CacheStatsItem[];
  totalBytes: number;
  dir?: string;
}

export interface CacheCleanResult {
  ok: boolean;
  message?: string;
  cleared: { id: CacheCleanupKind; files: number; bytes: number }[];
  failed: { id: CacheCleanupKind; message: string }[];
  freedBytes: number;
  removedFiles: number;
}

export interface ForgeApi {
  getSettings(): Promise<Settings>;
  /** 保存游戏目录。force=true 跳过「像不像游戏目录」的确认（用户坚持使用时） */
  setGamePath(path: string, force?: boolean): Promise<{
    ok: boolean;
    message?: string;
    probe?: GameProbe;
    /** 目录里没有 Darktide.exe / bundle 时要求二次确认 */
    needsConfirm?: boolean;
  }>;
  pickGameDir(): Promise<string | null>;
  probeGame(): Promise<GameProbe | null>;
  /**
   * 模组总开关：给 bundle 打 / 撤补丁（不改 mods 目录）。
   * enabled = true 是「下次启动游戏加载 mods」。返回的 probe 是操作后磁盘上的真实状态。
   */
  setModsEnabled(enabled: boolean): Promise<{
    ok: boolean;
    message?: string;
    /** 本来就是这个状态，什么都没做 */
    unchanged?: boolean;
    /** 磁盘状态确实变了 */
    changed?: boolean;
    probe?: GameProbe;
  }>;
  /** 当前是否有 Darktide.exe 在运行；ok=false 表示这次查询失败，界面应保持上一次状态 */
  isGameRunning(): Promise<{ ok: boolean; running: boolean }>;
  /** 启动游戏：优先走 Steam，失败时直启 binaries/Darktide.exe */
  launchGame(): Promise<{
    ok: boolean;
    message?: string;
    code?: 'running' | 'launching';
    running?: boolean;
    launching?: boolean;
    via?: 'steam' | 'exe';
    skippedLauncher?: boolean;
    appId?: string;
    probe?: GameProbe;
  }>;
  scanMods(): Promise<ScanResult>;
  readOrder(): Promise<{ text: string; entries: OrderEntry[] } | null>;
  setEnabled(name: string, enabled: boolean): Promise<{ ok: boolean; message?: string }>;
  setManyEnabled(
    names: string[],
    enabled: boolean,
  ): Promise<{ ok: boolean; message?: string; changedNames?: string[]; missing?: string[] }>;
  moveMod(name: string, target: number): Promise<{ ok: boolean; message?: string }>;
  moveManyMods(names: string[], beforeName: string | null): Promise<{ ok: boolean; message?: string }>;
  /**
   * 排序的统一入口。changed=false 表示「本来就在那个位置」，不是错误。
   * order 是新顺序，moved 是实际搬动的条目，界面用来给新位置打高亮。
   */
  moveGroup(
    ids: string[],
    targetId: string | null,
    position: 'before' | 'after' | 'start' | 'end',
  ): Promise<{ ok: boolean; changed?: boolean; message?: string; order?: string[]; moved?: string[]; backupPath?: string | null }>;
  /** 整份顺序写回（撤销 / 恢复原始排序） */
  applyOrder(ids: string[]): Promise<{ ok: boolean; message?: string }>;
  autoSortOrder(dryRun: boolean): Promise<{
    ok: boolean;
    message?: string;
    changed?: boolean;
    moves?: { name: string; from: number; to: number }[];
    cycles?: string[];
    missing?: string[];
    /** 谁缺了哪几个前置：缺的依赖按模组归档，通知里要能落到名字 */
    missingBy?: { name: string; deps: string[] }[];
    /** 真正参与排序的约束条数 / 作者声明的总条数 / 声明了依赖的模组数 */
    constraints?: number;
    declared?: number;
    declarers?: number;
    /** 其中来自社区规则表的先后约束条数 */
    ruleConstraints?: number;
    /** 钉在最前面、没参与排序的模组（dmf 与规则表必装） */
    pinned?: string[];
    /** 这次排序有没有用上社区规则包；false 表示只按 .mod 声明的约束算 */
    rulesLoaded?: boolean;
    rulesVersion?: string;
  }>;
  disableAll(): Promise<{ ok: boolean; message?: string }>;
  /** 一键修复顺序文件：清失效行 / 补未登记 / 从零生成 / 移除 base·dmf 行 */
  repairOrder(
    task: 'missing' | 'unlisted' | 'create' | 'reserved',
  ): Promise<{ ok: boolean; message?: string; removed?: string[]; added?: string[]; count?: number; created?: boolean }>;
  /** 单条小修：去重、删行、追加、挪到依赖后面、启用、禁用 */
  quickFixOrder(
    kind: 'dedupe' | 'remove' | 'append' | 'move-after' | 'enable' | 'disable',
    payload?: { name?: string; after?: string },
  ): Promise<{ ok: boolean; message?: string }>;
  createModsDir(): Promise<{ ok: boolean; message?: string; existed?: boolean }>;
  openGameFolder(): Promise<{ ok: boolean; message?: string }>;
  /** 社区规则检查：过时模组、互斥冲突、缺必装、必须排最前的没排前面 */
  rulesFindings(): Promise<RuleFindings>;
  /** 规则包状态：导没导入、版本、各类条数、上次检查时间 */
  rulesStatus(): Promise<RulesStatus>;
  /** 检查并拉取规则包更新；{ auto: true } 会遵守自动更新开关与 24h / 游戏更新节流 */
  rulesCheckUpdate(opts?: { auto?: boolean }): Promise<RulesCheckUpdateResult>;
    rulesImport(file?: string): Promise<RulesStatus & { canceled?: boolean }>;
  rulesClear(): Promise<{ ok: boolean }>;
  /** 打开上游数据文件的页面：rules = 社区规则表，modDb = 模组中文名库 */
  openDataSource(kind: 'rules' | 'modDb'): Promise<{ ok: boolean; url?: string; message?: string }>;
  /** 裁掉指向已不存在模组的本地缓存条目（手填信息 / N 网元数据 / 封面），返回各样删了多少 */
  pruneOrphanCaches(): Promise<{ overrides: number; meta: number; covers: number }>;
  /** 把「必须排最前」的模组整体前置 */
  moveToTop(names: string[]): Promise<{ ok: boolean; message?: string; moved?: string[] }>;

  /* ---- 外部模组数据库 ---- */
  modDbStatus(): Promise<ModDbStatus>;
  modDbImport(file?: string): Promise<ModDbStatus & { canceled?: boolean }>;
  modDbClear(): Promise<{ ok: boolean }>;
  openModFolder(folder: string): Promise<{ ok: boolean; message?: string }>;
  pickArchives(): Promise<string[]>;
  getPathForFile(file: File): string;
  planBatch(paths: string[]): Promise<PlanBatchResponse>;
  installBatch(
    archivePaths: string[],
    addToOrder: boolean,
    sources?: Record<string, { modId: number; fileId: number | null; version: string | null }>,
  ): Promise<{ ok: boolean; message?: string; results?: InstallResult[] }>;
  /** Darktide Mod Loader：落点是游戏根目录，返回每个文件的写入/覆盖统计 */
  installModLoader(paths: string[]): Promise<{ ok: boolean; message?: string; results?: LoaderInstallResult[] }>;
  setAutomation(patch: {
    autoInstall?: boolean;
    autoEnable?: boolean;
    checkUpdateOnStart?: boolean;
    rulesAutoUpdate?: boolean;
  }): Promise<{ ok: boolean; settings?: Settings }>;
  setDesktop(patch: { trayOnClose?: boolean; autoLaunch?: boolean }): Promise<{
    ok: boolean;
    settings?: Settings;
    packaged?: boolean;
  }>;
  /** 通知位置、启动行为、引导状态这类纯界面偏好 */
  setPrefs(patch: {
    toastPos?: Settings['toastPos'];
    restoreLastView?: boolean;
    onboarded?: boolean;
    language?: Settings['language'];
    skipLauncher?: boolean;
  }): Promise<{
    ok: boolean;
    settings?: Settings;
  }>;
  /** 模组所在磁盘的容量，用来画占用条；拿不到就 ok:false，界面不显示 */
  diskUsage(): Promise<{ ok: boolean; root?: string; drive?: string; total?: number; free?: number }>;
  /** 关于本机：版本号与运行环境 */
  appInfo(): Promise<{
    appVersion: string;
    electron: string;
    chrome: string;
    node: string;
    platform: string;
    arch: string;
    userData: string;
    logs: string;
    packaged: boolean;
  }>;
  onAutoInstalled(handler: (payload: AutoInstalledPayload) => void): () => void;
  uninstallMod(folder: string): Promise<{ ok: boolean; message?: string; trashPath?: string; orderCleaned?: boolean }>;
  uninstallMany(folders: string[]): Promise<{
    ok: boolean;
    message?: string;
    removed?: number;
    failed?: { folder: string; message: string }[];
    orderCleaned?: boolean;
  }>;
  /** 分类标签：键是 mods/ 下的目录名 */
  getModTags(): Promise<{ ok: boolean; tags: Record<string, string[]> }>;
  setModTags(folder: string, tags: string[]): Promise<{ ok: boolean; message?: string; tags?: string[] }>;
  addTagMany(folders: string[], tag: string): Promise<{ ok: boolean; message?: string; changed?: number; tag?: string }>;
  /** 分类清单：先建好、再往上贴，列表和右键菜单都从这里选 */
  tagGroups(): Promise<{ ok: boolean; groups: string[]; counts: Record<string, number> }>;
  createTagGroup(name: string): Promise<{ ok: boolean; message?: string; groups?: string[]; name?: string }>;
  renameTagGroup(
    from: string,
    to: string,
  ): Promise<{ ok: boolean; message?: string; groups?: string[]; tags?: Record<string, string[]>; name?: string }>;
  deleteTagGroup(
    name: string,
  ): Promise<{ ok: boolean; message?: string; groups?: string[]; tags?: Record<string, string[]> }>;
  removeTagMany(folders: string[], name: string): Promise<{ ok: boolean; message?: string; changed?: number }>;
  clearTagMany(folders: string[]): Promise<{ ok: boolean; message?: string; changed?: number }>;
  /** 按「最后填的 N 网链接」补齐名字 / 作者 / 简介；命中的走缓存，不发请求 */
  netDetailsLoad(): Promise<{
    ok: boolean;
    message?: string;
    details?: Record<string, ModNetDetail>;
    asked?: number;
    failed?: number;
  }>;
  /** 整份详情缓存快照：folder → 详情，用来显示「出处是哪个编号」 */
  netDetailCache(): Promise<{ ok: boolean; details?: Record<string, ModNetDetail> }>;
  modSources(): Promise<{ ok: boolean; message?: string; items: ModSource[] }>;
  listNxm(): Promise<PendingNxm[]>;
  removeNxm(id: string): Promise<{ ok: boolean }>;
  clearNxm(): Promise<{ ok: boolean }>;
  registerNxmProtocol(): Promise<{ ok: boolean; message: string }>;
  openModPage(modId: number): Promise<{ ok: boolean; message?: string }>;
  /** 文件页（?tab=files），fileId 用来定位到具体那一行 */
  openModFilePage(modId: number, fileId: number | null): Promise<{ ok: boolean; message?: string; url?: string }>;
  nexusSearchPage(keyword: string): Promise<{
    ok: boolean;
    message?: string;
    url?: string;
    /** 实际拿去搜的关键词（下划线、标点已洗成空格） */
    keyword?: string;
    raw?: string;
    changed?: boolean;
  }>;
  nxmDownload(id: string): Promise<{
    ok: boolean;
    message?: string;
    needManual?: boolean;
    modPageUrl?: string;
    taskId?: string;
    queued?: boolean;
    opened?: boolean;
  }>;
  onNxmChanged(handler: () => void): () => void;
  /** 导出整合包：folders 必须是 mods 下真实存在的目录名 */
  exportModPack(req: {
    folders: string[];
    includeFiles: boolean;
    rows: Array<{
      folder: string;
      name: string;
      version: string | null;
      author: string | null;
      enabled: boolean;
      orderIndex: number | null;
      bytes: number;
      requires: string[];
      loadAfter: string[];
      nexus: { modId: number; url: string } | null;
      tags: string[];
    }>;
  }): Promise<{
    ok: boolean;
    canceled?: boolean;
    message?: string;
    path?: string;
    name?: string;
    bytes?: number;
    modCount?: number;
    includeFiles?: boolean;
  }>;
  /** 导出表格（CSV）：表头由界面按当前语言给 */
  exportModTable(req: {
    headers: string[];
    rows: Array<Array<string | number | null>>;
  }): Promise<{
    ok: boolean;
    canceled?: boolean;
    message?: string;
    path?: string;
    name?: string;
    bytes?: number;
    rows?: number;
  }>;
  readModLinks(): Promise<{
    ok: boolean;
    links: Record<string, { modId: number; url: string; at: number; auto?: boolean }>;
    noResults?: LinkMiss[];
  }>;
  setModLink(
    folder: string,
    input: string,
    seed?: LinkCandidateSeed,
  ): Promise<{ ok: boolean; message?: string; modId?: number; url?: string; cleared?: boolean; duplicateOf?: string | null }>;
  /** 把没编号的模组整体自动搜一遍：多条结果留空，唯一结果才认领 */
  autoFillLinks(): Promise<AutoLinkSummary>;
  /** 「去挑」：按目录名搜出可以点选的候选 */
  linkCandidates(folder: string): Promise<{
    ok: boolean;
    /** 失败原因码，界面按它翻译；message 只用于日志兜底 */
    code?: 'badFolder' | 'noGamePath' | 'noApiKey' | 'modNotFound' | 'noKeyword' | 'nexusError';
    message?: string;
    keyword: string;
    total: number;
    items: LinkCandidate[];
  }>;
  /** 待挑清单：搜到多条、还没定的目录（落过盘，重启后还在） */
  pendingPicks(): Promise<{ ok: boolean; items: PendingPick[] }>;
  onAutoLinked(handler: (payload: AutoLinkSummary & { scope: string }) => void): () => void;
  setModOverride(
    folder: string,
    patch: Partial<Record<'name' | 'version' | 'author' | 'description', string | null>>,
  ): Promise<{ ok: boolean; message?: string; cleared?: boolean; override?: Record<string, string> }>;

  /* ---- 翻译（默认离线模型，可切有道智云）---- */
  translateStatus(): Promise<{
    ok: boolean;
    engine: 'offline' | 'youdao';
    configured: boolean;
    enabled: boolean;
    names: boolean;
    offline: OfflineStatus;
  }>;
  translateOpenConsole(): Promise<{ ok: boolean }>;
  translateSetEngine(engine: 'offline' | 'youdao'): Promise<{ ok: boolean; engine?: 'offline' | 'youdao' }>;
  translateOfflineStatus(): Promise<{ ok: boolean } & OfflineStatus>;
  translateOfflinePrepare(): Promise<{ ok: boolean; message?: string } & OfflineStatus>;
  onTranslateOfflineProgress(handler: (status: OfflineStatus) => void): () => void;
  translateSave(payload: { appKey: string; appSecret: string; enabled?: boolean }): Promise<{
    ok: boolean;
    message?: string;
    /** 测试成功时的译文样例，用来证明密钥真的能用 */
    sample?: string;
  }>;
  translateSetEnabled(enabled: boolean): Promise<{ ok: boolean }>;
  translateSetNames(names: boolean): Promise<{ ok: boolean }>;
  translateText(text: string): Promise<{ ok: boolean; translation?: string; message?: string; errorCode?: string }>;
  translateCacheStats(): Promise<{ ok: boolean; count: number; bytes: number }>;
  translateClearCache(): Promise<{ ok: boolean; cleared: number }>;
  nexusStatus(): Promise<{ hasKey: boolean; account: { name: string; isPremium: boolean } | null }>;
  nexusQuota(): Promise<{
    ok: boolean;
    message?: string;
    quota?: {
      dailyLimit: number;
      dailyRemaining: number;
      dailyReset: string;
      hourlyLimit: number;
      hourlyRemaining: number;
      hourlyReset: string;
    };
    user?: { name: string; isPremium: boolean };
  }>;
  openKeyPage(): Promise<{ ok: boolean }>;
  nexusSetKey(apiKey: string): Promise<{ ok: boolean; message?: string; user?: { name: string; isPremium: boolean } }>;
  /** 退出账号：清掉本机 key 与缓存的账号名，模组和其它数据不动 */
  nexusClearKey(): Promise<{ ok: boolean; message?: string }>;
  nexusMods(kind: 'trending' | 'latest', period?: string): Promise<{ ok: boolean; message?: string; mods?: NexusMod[] }>;
  nexusFiles(modId: number): Promise<{ ok: boolean; message?: string; files?: NexusFile[] }>;
  /**
   * 查更新。传 folders 就只查这几个目录（装完 / 升级完立刻核对用），不传是全量。
   * 局部查询返回 partial: true，界面要把结果合并进旧列表而不是整体替换。
   */
  checkModUpdates(folders?: string[]): Promise<{
    ok: boolean;
    message?: string;
    rows?: ModUpdateRow[];
    /** 既没来源记录、info.json 里也没 N 网链接，查不了的模组数 */
    skipped?: number;
    /** 上面那些查不了的模组目录名，界面据此在列表里标出来、并给一句「去编辑里填编号」 */
    skippedFolders?: string[];
    /** 这次没查到版本的模组数（网络或限流） */
    failed?: number;
    updates?: number;
    checkedAt?: number;
    /** 只查了部分目录 */
    partial?: boolean;
  }>;
  /** 更新检查的进度推送；返回取消订阅函数 */
  onUpdatesProgress(callback: (progress: { done: number; total: number; label: string }) => void): () => void;
  /** 只算「哪些模组没关联 N 网」，纯本地不联网；扫完盘调一次，未关联标记立刻有数 */
  localUpdateScan(): Promise<{ ok: boolean; message?: string; unlinked: string[] }>;
  /** 上次全量检查的快照；没有返回 null，界面按「还没查过」显示 */
  readUpdateCache(): Promise<{ ok: boolean; cache: UpdateCache | null }>;
  applyModUpdate(folder: string): Promise<{ ok: boolean; message?: string; opened?: boolean; url?: string; taskId?: string; queued?: boolean; modPageUrl?: string }>;
  /** 已安装列表的封面图：folder → 图片地址，没图的模组不出现在结果里 */
  coversLoad(items: { folder: string; homepage: string | null }[]): Promise<{ ok: boolean; message?: string; covers?: Record<string, string> }>;
  nexusSearch(options: {
    keyword?: string;
    sort?: 'downloads' | 'endorsements' | 'createdAt' | 'updatedAt';
    offset?: number;
    count?: number;
  }): Promise<{ ok: boolean; message?: string; mods?: NexusMod[]; totalCount?: number }>;
  /** 我的收藏（N 网 tracked）。withDetails=false 只回编号，省请求 */
  nexusTracked(withDetails?: boolean): Promise<{
    ok: boolean;
    message?: string;
    ids?: number[];
    mods?: NexusMod[];
    missing?: number[];
  }>;
  nexusTrack(modId: number, tracked: boolean): Promise<{ ok: boolean; message?: string; tracked?: boolean }>;
  onNxmReceived(handler: (item: PendingNxm) => void): () => void;

  /* ---- 诊断与日志 ---- */
  diagnose(): Promise<DiagnoseResponse>;
  diagnoseReport(): Promise<{ ok: boolean; text?: string; bytes?: number; message?: string }>;
  logTail(limit?: number): Promise<{ ok: boolean; lines: LogLine[]; dir?: string; file?: string; message?: string }>;
  logRead(limit?: number): Promise<{ ok: boolean; lines: string[]; message?: string }>;
  logOpenDir(): Promise<{ ok: boolean }>;
  logClear(): Promise<{ ok: boolean; message?: string }>;
  logStats(): Promise<{ ok: boolean; bytes: number; files: { name: string; bytes: number }[]; dir: string }>;
  /** 分类缓存清理：按类型统计 / 清理过期或可重建的缓存 */
  cacheStats(): Promise<CacheStatsResponse>;
  cleanCaches(kinds: CacheCleanupKind[]): Promise<CacheCleanResult>;
  trashList(): Promise<{ ok: boolean; dir: string; items: TrashItem[]; bytes: number }>;
  trashOpen(): Promise<{ ok: boolean; message?: string; dir?: string }>;
  trashClear(name?: string): Promise<{ ok: boolean; message?: string; removed: number; bytes: number }>;

  /** 外观：主题 / 背景 / 可见度 / 界面缩放，一次只带要改的字段 */
  setAppearance(patch: {
    theme?: Settings['theme'];
    bgMode?: Settings['bgMode'];
    bgImage?: string;
    bgOpacity?: number;
    uiScale?: number;
  }): Promise<{ ok: boolean; settings?: Settings; message?: string }>;
  /** 选一张本地图片当背景，成功返回可直接塞进 CSS 的 data URI */
  pickBackdrop(): Promise<{ ok: boolean; dataUrl?: string; message?: string }>;
  /** 读取上次存下的自定义背景图 */
  getBackdrop(): Promise<{ ok: boolean; dataUrl?: string }>;
  updateState(): Promise<{ state: UpdateState; version: string }>;
  checkUpdate(): Promise<{ state: UpdateState; version: string }>;
  downloadUpdate(): Promise<{ state: UpdateState; version: string }>;
  installUpdate(): Promise<{ ok: boolean }>;
  onUpdateState(handler: (state: UpdateState) => void): () => void;
}

declare global {
  interface Window {
    api: ForgeApi;
  }
}

