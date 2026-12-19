import { contextBridge, ipcRenderer, webUtils } from 'electron';

/** 渲染进程能看到的全部能力，白名单式暴露，多一个都不给 */
const api = {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setGamePath: (path: string, force = false) =>
    ipcRenderer.invoke('settings:setGamePath', path, force),
  pickGameDir: () => ipcRenderer.invoke('app:pickGameDir'),
  probeGame: () => ipcRenderer.invoke('game:probe'),
  /**
   * 模组总开关：给 bundle 打 / 撤补丁。enabled = true 表示「下次启动游戏加载 mods」。
   * 返回里的 probe 是操作完后磁盘上的真实状态，界面以它为准。
   */
  setModsEnabled: (enabled: boolean) => ipcRenderer.invoke('game:setMods', enabled),
  /** 当前是否有 Darktide.exe 在运行（界面按钮状态轮询用） */
  isGameRunning: () => ipcRenderer.invoke('game:running') as Promise<{ ok: boolean; running: boolean }>,
  /** 启动游戏：优先交给 Steam，失败再直启 exe */
  launchGame: () => ipcRenderer.invoke('game:launch'),
  scanMods: () => ipcRenderer.invoke('mods:scan'),
  readOrder: () => ipcRenderer.invoke('order:read'),
  setEnabled: (name: string, enabled: boolean) => ipcRenderer.invoke('order:setEnabled', name, enabled),
  setManyEnabled: (names: string[], enabled: boolean) => ipcRenderer.invoke('order:setMany', names, enabled),
  moveMod: (name: string, target: number) => ipcRenderer.invoke('order:move', name, target),
  moveManyMods: (names: string[], beforeName: string | null) => ipcRenderer.invoke('order:moveMany', names, beforeName),
  /** 排序的唯一入口：把一组模组挪到目标上方/下方/最前/最后 */
  moveGroup: (ids: string[], targetId: string | null, position: 'before' | 'after' | 'start' | 'end') =>
    ipcRenderer.invoke('order:moveGroup', ids, targetId, position),
  /** 整份顺序写回：撤销、恢复原始排序 */
  applyOrder: (ids: string[]) => ipcRenderer.invoke('order:applyOrder', ids),
  autoSortOrder: (dryRun: boolean) => ipcRenderer.invoke('order:autoSort', dryRun),
  disableAll: () => ipcRenderer.invoke('order:disableAll'),
  /** 一键修复顺序文件：清失效行 / 补未登记 / 从零生成 */
  repairOrder: (task: 'missing' | 'unlisted' | 'create' | 'reserved') => ipcRenderer.invoke('order:repair', task),
  /** 单条小修：去重、删行、追加、挪到依赖后面、启用、禁用 */
  quickFixOrder: (
    kind: 'dedupe' | 'remove' | 'append' | 'move-after' | 'enable' | 'disable',
    payload?: { name?: string; after?: string },
  ) => ipcRenderer.invoke('order:quickFix', kind, payload ?? {}),
  /** 建 mods 目录（DML 装好了但目录没建的情况） */
  createModsDir: () => ipcRenderer.invoke('game:createModsDir'),
  /** 打开游戏根目录（打补丁、清空间、放 bat 都要用） */
  openGameFolder: () => ipcRenderer.invoke('game:openFolder'),
  /** 社区规则检查：过时模组、互斥冲突、缺必装、必须排最前的没排前面 */
  rulesFindings: () => ipcRenderer.invoke('rules:findings'),
  /** 规则包状态：导没导入、版本、各类条数、上次检查时间 */
  rulesStatus: () => ipcRenderer.invoke('rules:status'),
  /** 检查 / 拉取规则包更新；{ auto: true } 会遵守自动更新开关与 24h / 游戏更新节流 */
  rulesCheckUpdate: (opts?: { auto?: boolean }) => ipcRenderer.invoke('rules:checkUpdate', opts),
    /** 导入规则包；带路径时直接用（拖文件），不带就弹对话框 */
  rulesImport: (file?: string) => ipcRenderer.invoke('rules:import', file),
  /** 移除本机规则包 */
  rulesClear: () => ipcRenderer.invoke('rules:clear'),
  /** 在浏览器里打开上游数据文件的页面（规则表 / 中文名库） */
  openDataSource: (kind: 'rules' | 'modDb') => ipcRenderer.invoke('data:openSource', kind),
  /** 裁掉指向已不存在模组的本地缓存条目（手填信息 / N 网元数据 / 封面） */
  pruneOrphanCaches: () => ipcRenderer.invoke('cache:prune'),
  /** 把「必须排最前」的模组整体前置 */
  moveToTop: (names: string[]) => ipcRenderer.invoke('order:moveTop', names),

  /* ---- 外部模组数据库：中文名、作者、分类、N 网链接 ---- */
  modDbStatus: () => ipcRenderer.invoke('moddb:status'),
  modDbImport: (file?: string) => ipcRenderer.invoke('moddb:import', file),
  modDbClear: () => ipcRenderer.invoke('moddb:clear'),
  openModFolder: (folder: string) => ipcRenderer.invoke('mod:openFolder', folder),
  pickArchives: () => ipcRenderer.invoke('mod:pickArchives'),
  // 拖进来的 File 在隔离环境里没有 path 属性，Electron 32+ 只能用 webUtils 换真实路径
  getPathForFile: (file: unknown) => webUtils.getPathForFile(file as never),
  planBatch: (paths: string[]) => ipcRenderer.invoke('mod:planBatch', paths),
  installBatch: (
    archivePaths: string[],
    addToOrder: boolean,
    sources?: Record<string, { modId: number; fileId: number | null; version: string | null }>,
  ) => ipcRenderer.invoke('mod:installBatch', archivePaths, addToOrder, sources),
  // Darktide Mod Loader 单个入口：落点是游戏根目录，不进 mods
  installModLoader: (paths: string[]) => ipcRenderer.invoke('mod:installLoader', paths),
  uninstallMod: (folder: string) => ipcRenderer.invoke('mod:uninstall', folder),
  uninstallMany: (folders: string[]) => ipcRenderer.invoke('mod:uninstallMany', folders),
  getModTags: () => ipcRenderer.invoke('mods:tags'),
  setModTags: (folder: string, tags: string[]) => ipcRenderer.invoke('mods:setTags', folder, tags),
  addTagMany: (folders: string[], tag: string) => ipcRenderer.invoke('mods:addTagMany', folders, tag),
  tagGroups: () => ipcRenderer.invoke('tags:groups'),
  createTagGroup: (name: string) => ipcRenderer.invoke('tags:create', name),
  renameTagGroup: (from: string, to: string) => ipcRenderer.invoke('tags:rename', from, to),
  deleteTagGroup: (name: string) => ipcRenderer.invoke('tags:delete', name),
  removeTagMany: (folders: string[], name: string) => ipcRenderer.invoke('tags:removeMany', folders, name),
  clearTagMany: (folders: string[]) => ipcRenderer.invoke('tags:clearMany', folders),
  /** 按「最后填的 N 网链接」补齐名字 / 作者 / 简介（带缓存，第二次零请求） */
  netDetailsLoad: () => ipcRenderer.invoke('mods:netDetails'),
  netDetailCache: () => ipcRenderer.invoke('mods:netMeta'),
  /** 已安装模组的来源记录（modId / fileId / version），发现页判「已安装」用 */
  modSources: () => ipcRenderer.invoke('mod:sources'),
  /** 外观：主题、背景壁纸、背景可见度、界面缩放，一次只带要改的字段 */
  setAppearance: (patch: {
    theme?: 'dark' | 'light' | 'deep' | 'tundra' | 'dusk' | 'sand';
    bgMode?: 'none' | 'vermilion' | 'ash' | 'gilt' | 'void' | 'custom';
    bgImage?: string;
    bgOpacity?: number;
    uiScale?: number;
  }) => ipcRenderer.invoke('settings:setAppearance', patch),
  /** 选一张本地图片当背景，返回绝对路径（取消返回 null） */
  pickBackdrop: () => ipcRenderer.invoke('app:pickBackdrop'),
  /** 自动化：是否自动安装、自动装完是否自动启用、启动时是否自动查更新、自动检查规则包 */
  setAutomation: (patch: {
    autoInstall?: boolean;
    autoEnable?: boolean;
    checkUpdateOnStart?: boolean;
    rulesAutoUpdate?: boolean;
  }) => ipcRenderer.invoke('settings:setAutomation', patch),
  setDesktop: (patch: { trayOnClose?: boolean; autoLaunch?: boolean }) =>
    ipcRenderer.invoke('settings:setDesktop', patch),
  /** 通知位置、启动时恢复上次页面、界面语言 */
  setPrefs: (patch: {
    toastPos?: 'br' | 'bl' | 'tr' | 'tl';
    restoreLastView?: boolean;
    onboarded?: boolean;
    language?: 'auto' | 'zh' | 'en';
    /** 跳过游戏启动器：勾上后「启动游戏」直接起 binaries/Darktide.exe */
    skipLauncher?: boolean;
  }) => ipcRenderer.invoke('settings:setPrefs', patch),
  /** 磁盘容量（设置页画占用条用） */
  diskUsage: () => ipcRenderer.invoke('system:diskUsage'),
  /** 关于本机：版本号与运行环境 */
  appInfo: () => ipcRenderer.invoke('system:info'),

  // nxm / Nexus 账号
  listNxm: () => ipcRenderer.invoke('nxm:list'),
  removeNxm: (id: string) => ipcRenderer.invoke('nxm:remove', id),
  clearNxm: () => ipcRenderer.invoke('nxm:clear'),
  registerNxmProtocol: () => ipcRenderer.invoke('nxm:registerProtocol'),
  openModPage: (modId: number) => ipcRenderer.invoke('nxm:openModPage', modId),
  /** 打开模组的文件页（带 ?tab=files），有 fileId 时定位到具体那一行 */
  openModFilePage: (modId: number, fileId: number | null) =>
    ipcRenderer.invoke('nxm:openFilePage', modId, fileId),
  nexusSearchPage: (keyword: string) => ipcRenderer.invoke('nexus:searchPage', keyword),
  /** nxm 请求：不带下载器，主进程直接把文件页开在系统浏览器里 */
  nxmDownload: (id: string) => ipcRenderer.invoke('nxm:download', id),
  /** 导出整合包：folders 必须是 mods 下真实存在的目录名 */
  exportModPack: (req: { folders: string[]; includeFiles: boolean; rows: unknown[] }) =>
    ipcRenderer.invoke('export:modpack', req),
  /** 导出表格：表头跟着界面语言走，主进程只负责转义与落盘 */
  exportModTable: (req: { headers: string[]; rows: Array<Array<string | number | null>> }) =>
    ipcRenderer.invoke('export:table', req),
  readModLinks: () => ipcRenderer.invoke('links:read'),
  setModLink: (folder: string, input: string, seed?: unknown) =>
    ipcRenderer.invoke('links:set', folder, input, seed),
  /** 把没编号的模组整体自动搜一遍（多条结果留空，唯一结果才认领） */
  autoFillLinks: () => ipcRenderer.invoke('links:autoFill'),
  /** 「去挑」里的候选列表：按目录名搜 N 网，返回可以点选的那几条 */
  linkCandidates: (folder: string) => ipcRenderer.invoke('links:candidates', folder),
  /** 待挑清单（搜到多条、还没定的那些）：落过盘，重启后还能接着挑 */
  pendingPicks: () => ipcRenderer.invoke('links:pendingPicks'),
  /** 装完后台认领完的通知：界面据此刷新编号并提示 */
  onAutoLinked: (handler: (payload: unknown) => void) => {
    const listener = (_e: unknown, payload: unknown) => handler(payload);
    ipcRenderer.on('modlinks:auto', listener);
    return () => ipcRenderer.removeListener('modlinks:auto', listener);
  },
  setModOverride: (folder: string, patch: unknown) => ipcRenderer.invoke('overrides:set', folder, patch),

  /* ---- 翻译（默认离线模型，可切有道智云）---- */
  translateStatus: () => ipcRenderer.invoke('translate:status'),
  translateOpenConsole: () => ipcRenderer.invoke('translate:openConsole'),
  translateSetEngine: (engine: 'offline' | 'youdao') => ipcRenderer.invoke('translate:setEngine', engine),
  /** 离线模型状态（是否已下载、下载进度、占用大小、模型目录） */
  translateOfflineStatus: () => ipcRenderer.invoke('translate:offlineStatus'),
  /** 下载并加载离线模型；进度走 onTranslateOfflineProgress */
  translateOfflinePrepare: () => ipcRenderer.invoke('translate:offlinePrepare'),
  /**
   * 订阅离线模型的下载进度。
   * 返回取消订阅函数：组件卸载/切页时不摘掉，监听会一条条堆起来，
   * 每帧都往一个已经没人看的 ref 上写。
   */
  onTranslateOfflineProgress: (cb: (status: unknown) => void) => {
    const handler = (_e: unknown, status: unknown): void => cb(status);
    ipcRenderer.on('translate:offlineProgress', handler);
    return () => ipcRenderer.removeListener('translate:offlineProgress', handler);
  },
  translateSave: (payload: { appKey: string; appSecret: string; enabled?: boolean }) => ipcRenderer.invoke('translate:save', payload),
  translateSetEnabled: (enabled: boolean) => ipcRenderer.invoke('translate:setEnabled', enabled),
  /** 名称翻译开关（列表里英文名后面跟中文译名） */
  translateSetNames: (names: boolean) => ipcRenderer.invoke('translate:setNames', names),
  translateText: (text: string) => ipcRenderer.invoke('translate:text', text),
  translateCacheStats: () => ipcRenderer.invoke('translate:cacheStats'),
  translateClearCache: () => ipcRenderer.invoke('translate:clearCache'),
  /* ---- 诊断与日志 ---- */
  /** 跑一次完整检查：游戏目录、DML、顺序、依赖、账号、磁盘 */
  diagnose: () => ipcRenderer.invoke('diag:run'),
  /** 生成纯文本报告并写进剪贴板（主进程拼文本，渲染层不接触原始事实） */
  diagnoseReport: () => ipcRenderer.invoke('diag:report'),
  /** 内存里最近的日志行，进度条那种高频写入不会把它冲爆 */
  logTail: (limit?: number) => ipcRenderer.invoke('log:tail', limit),
  /** 读当天日志文件：内存缓冲只有 400 行，翻更早的记录走这里 */
  logRead: (limit?: number) => ipcRenderer.invoke('log:read', limit),
  logOpenDir: () => ipcRenderer.invoke('log:openDir'),
  logClear: () => ipcRenderer.invoke('log:clear'),
  logStats: () => ipcRenderer.invoke('logs:stats'),
  /** 分类缓存清理：先看每种缓存占多少，再按勾选的类型清理（主进程只认固定白名单） */
  cacheStats: () => ipcRenderer.invoke('caches:stats'),
  cleanCaches: (
    kinds: ('translation' | 'covers' | 'nexusMeta' | 'updates' | 'autoLink' | 'logs')[],
  ) => ipcRenderer.invoke('caches:clean', kinds),
  /** 回收站：被卸载 / 覆盖安装的旧模组目录都在这儿，占地方但能救回来 */
  trashList: () => ipcRenderer.invoke('trash:list'),
  trashOpen: () => ipcRenderer.invoke('trash:open'),
  trashClear: (name?: string) => ipcRenderer.invoke('trash:clear', name),
  nexusStatus: () => ipcRenderer.invoke('nexus:status'),
  nexusQuota: () => ipcRenderer.invoke('nexus:quota'),
  openKeyPage: () => ipcRenderer.invoke('nexus:openKeyPage'),
  nexusSetKey: (apiKey: string) => ipcRenderer.invoke('nexus:setKey', apiKey),
  nexusClearKey: () => ipcRenderer.invoke('nexus:clearKey'),
  nexusMods: (kind: 'trending' | 'latest', period?: string) => ipcRenderer.invoke('nexus:mods', kind, period),
  /** 某个模组的可下载版本列表（发现页卡片里的下拉） */
  nexusFiles: (modId: number) => ipcRenderer.invoke('nexus:files', modId),
  /** 我的收藏：withDetails=false 只要编号（发现页卡片上标星用），true 才补名字封面 */
  nexusTracked: (withDetails?: boolean) => ipcRenderer.invoke('nexus:tracked', withDetails),
  /** 加 / 取消收藏（N 网 tracked） */
  nexusTrack: (modId: number, tracked: boolean) => ipcRenderer.invoke('nexus:track', modId, tracked),
  /**
   * 查一遍「装了的是不是旧版」：来源记录或 info.json 里的 N 网链接二选一，结果里带最新版本号。
   * 传 folders 就只查这几个目录（装完 / 升级完立刻核对用），不传是全量。
   */
  checkModUpdates: (folders?: string[]) => ipcRenderer.invoke('updates:check', folders),
  /**
   * 只算「哪些模组没关联 N 网」，纯本地、不联网。
   * 扫完盘调一次，未关联标记和筛选计数就不用等用户手点检查（issue #2 第 3 条）。
   */
  localUpdateScan: () => ipcRenderer.invoke('updates:local'),
  /** 上次全量检查的快照：启动时先把「可更新 / 未关联」铺回来，有新版也不用手点才看得见 */
  readUpdateCache: () => ipcRenderer.invoke('updates:cache'),
  /**
   * 更新检查的进度：主进程每问完一个 modId 推一次 { done, total, label }。
   * 返回取消订阅函数，组件卸载时调用，避免热更新后挂一堆监听。
   */
  onUpdatesProgress: (callback: (progress: { done: number; total: number; label: string }) => void) => {
    const handler = (_event: unknown, progress: { done: number; total: number; label: string }) => callback(progress);
    ipcRenderer.on('updates:progress', handler);
    return () => ipcRenderer.removeListener('updates:progress', handler);
  },
  /** 已安装列表的封面图：按 info.json 的 homepage 解析出的 modId 去 N 网取，缓存 30 天 */
  coversLoad: (items: { folder: string; homepage: string | null }[]) => ipcRenderer.invoke('covers:load', items),
  /** 把某个模组升到 N 网主文件的最新版：会员直接下，免费账号打开文件页 */
  applyModUpdate: (folder: string) => ipcRenderer.invoke('updates:apply', folder),
  /** 发现页分页列表：关键词 + 排序 + offset，一次一页 */
  nexusSearch: (options: { keyword?: string; sort?: 'downloads' | 'endorsements' | 'createdAt' | 'updatedAt'; offset?: number; count?: number }) =>
    ipcRenderer.invoke('nexus:search', options),
  /** 主进程收到 nxm 链接时会推一条事件过来，返回取消订阅函数 */
  onNxmReceived: (handler: (item: unknown) => void) => {
    const listener = (_e: unknown, item: unknown) => handler(item);
    ipcRenderer.on('nxm:received', listener);
    return () => ipcRenderer.removeListener('nxm:received', listener);
  },

  // 自动更新
  updateState: () => ipcRenderer.invoke('update:state'),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdateState: (handler: (state: unknown) => void) => {
    const listener = (_e: unknown, state: unknown) => handler(state);
    ipcRenderer.on('update:state', listener);
    return () => ipcRenderer.removeListener('update:state', listener);
  },
};

contextBridge.exposeInMainWorld('api', api);

export type ForgeApi = typeof api;
