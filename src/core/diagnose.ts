/**
 * 诊断：把「游戏装得对不对、为什么模组不生效、下载通道通不通」变成一组可判断的结论。
 *
 * 这一层只做判断，不碰磁盘 —— 所有事实由主进程采集后传进来。
 * 分开的理由很实际：规则是最容易改错的部分（谁算 error 谁算 warn），
 * 必须能脱离 Electron 一条条测；而采集那部分只能靠真机验。
 *
 * 判定口径：
 * - error：现在就有东西是坏的，模组不会生效（游戏目录、DML、依赖缺失）
 * - warn：能跑但会踩坑，或者缺了某个附加能力（DMF 未启用、日志过大、版本落后）
 * - info：纯陈述，用户可能想知道（免费账号、检测到 AML、日志占了多少）
 * - ok：检查通过
 */

export type DiagnoseStatus = 'ok' | 'warn' | 'error' | 'info';

export type DiagnoseGroup = 'game' | 'mods' | 'account' | 'app';

export const GROUP_LABEL: Record<DiagnoseGroup, string> = {
  game: '游戏与加载器',
  mods: '模组与加载顺序',
  account: '账号与翻译',
  app: '应用与磁盘',
};

export const GROUP_ORDER: DiagnoseGroup[] = ['game', 'mods', 'account', 'app'];

/**
 * 诊断项旁边的按钮。
 *
 * 只描述「要做什么」，不描述「怎么做」：这一层是纯逻辑，点了之后是调 IPC 还是切页，
 * 由渲染层按 kind 决定。这样规则可以脱离 Electron 单测，界面也能按需要改按钮文案。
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
  /** 一句话结论，界面上是粗体那一行 */
  title: string;
  /** 具体数据或原因 */
  detail: string;
  /** 怎么修；ok 的项没有 */
  fix?: string;
  /** 能就地修或能跳过去的，给一个按钮；纯陈述的项没有 */
  action?: DiagnoseAction;
  /**
   * 文案键（diag.items 下的分支名）与插值参数。
   * title/detail/fix 仍是中文原文：诊断报告要拼成一段中文文本给用户复制，
   * 界面则按 key 查词典，英文环境下渲染成英文。词典里没有这条时回落原文。
   */
  key?: string;
  params?: Record<string, string | number>;
}

/** 主进程采集到的原始事实。字段全部来自真实读取，没有「大概是这样」 */
export interface DiagnoseFacts {
  appVersion: string;
  platform: string;
  /** 应用运行方式：安装版 / 开发模式 */
  packaged: boolean;

  gamePath: string | null;
  gamePathExists: boolean;
  modsDirExists: boolean;
  hasDml: boolean;
  hasDmf: boolean;
  hasToggleScript: boolean;
  /** 当前是否已打补丁（bundle_database.data.bak 在不在） */
  hasBundlePatch: boolean;
  /** DML 的自检清单，主进程原样搬过来 */
  probeMissing: string[];

  modCount: number;
  enabledCount: number;
  /** 顺序文件里有、磁盘上没有 */
  missingFolders: number;
  /** 磁盘上有、顺序文件里没登记 */
  unlistedCount: number;
  /** 目录里找不到 .mod 的（多半是解压层级错了） */
  brokenFolders: string[];
  orderFileExists: boolean;
  orderEol: string;
  orderBytes: number;
  depErrors: number;
  depWarns: number;
  /** 用了 AML 三张表的模组数量；> 0 说明这位用户可能装了 AML */
  amlMods: number;
  /** null 表示没装 dmf */
  dmfEnabled: boolean | null;
  /** dmf 是否出现在顺序文件里。true 是**危险**状态：DML 要求列表里不含 dmf，否则游戏起不来 */
  dmfRegistered: boolean;
  /** 社区规则表版本（显示在检查详情里，方便对「我这条规则怎么没生效」有据可查） */
  ruleVersion: string;
  /** 规则包有没有导入。没导入时下面四个计数全是 0，但那不代表「没问题」，而是「没查」 */
  rulesLoaded: boolean;
  /** 装了但过时的模组个数 */
  ruleObsolete: number;
  /** 同时启用着的互斥模组对数 */
  ruleConflicts: number;
  /** 缺必装依赖的条数 */
  ruleMissingRequired: number;
  /** 必装模组被排到后面的个数 */
  ruleMandatoryNotFirst: number;

  nexusKeySet: boolean;
  accountName: string | null;
  accountPremium: boolean | null;
  translateConfigured: boolean;
  /** 走的哪条翻译路：离线看模型、有道看密钥，提示文案不一样 */
  translateEngine: 'offline' | 'youdao';
  translateEnabled: boolean;

  logsDir: string;
  logsBytes: number;
  trashCount: number;
  diskFreeBytes: number | null;
}

export interface DiagnoseResult {
  items: DiagnoseItem[];
  counts: Record<DiagnoseStatus, number>;
  /** 一句话总结，界面顶部用 */
  headline: string;
  /** headline 的词典键与插值参数（diag.headline 下）；界面优先按它翻译 */
  headlineKey?: string;
  headlineParams?: Record<string, string | number>;
}

const GB = 1024 * 1024 * 1024;

/** 字节数转人话；诊断页里所有体积都走这里，避免各处格式化不一致 */
export function humanBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

export function checkDiagnose(facts: DiagnoseFacts): DiagnoseResult {
  const items: DiagnoseItem[] = [];
  const add = (item: DiagnoseItem): void => {
    items.push(item);
  };

  /* ---------- 游戏与加载器 ---------- */

  if (!facts.gamePath) {
    add({
      id: 'game-path',
      group: 'game',
      status: 'error',
      key: 'gamePathMissing',
      title: '还没有设置游戏目录',
      detail: '没有目录就没法扫描、安装、排序，除了发现页和下载页都用不了。',
      fix: '到「设置」页点「选择游戏目录」，选到 Darktide.exe 所在的那一层。',
      action: { kind: 'pick-game', label: '选择游戏目录', key: 'pickGame' },
    });
  } else if (!facts.gamePathExists) {
    add({
      id: 'game-path',
      group: 'game',
      status: 'error',
      key: 'gamePathGone',
      params: { path: facts.gamePath },
      title: '游戏目录已经不存在了',
      detail: `记录的路径是 ${facts.gamePath}，现在读不到。多半是游戏卸载、移动了盘符，或者外接硬盘没插。`,
      fix: '确认游戏还在之后，到「设置」页重新选一次目录。',
      action: { kind: 'pick-game', label: '重新选择目录', key: 'pickGameAgain' },
    });
  } else {
    add({
      id: 'game-path',
      group: 'game',
      status: 'ok',
      key: 'gamePathOk',
      params: { path: facts.gamePath },
      title: '游戏目录可读',
      detail: facts.gamePath,
    });
  }

  if (facts.gamePath && facts.gamePathExists) {
    if (facts.hasDml) {
      add({
        id: 'dml',
        group: 'game',
        status: 'ok',
        key: 'dmlOk',
        title: 'Darktide Mod Loader 已安装',
        detail: 'binaries/mod_loader 存在，模组会被加载。',
      });
    } else {
      add({
        id: 'dml',
        group: 'game',
        status: 'error',
        key: 'dmlMissing',
        title: '缺少 Darktide Mod Loader',
        detail: 'binaries/mod_loader 不存在。没有它，mods 目录里放多少模组游戏都不会读。',
        fix: '去 N 网装 DML（mod 19），解压到游戏根目录，再回来重新检查。',
        action: { kind: 'open-mod-page', label: '去装 DML', modId: 19, key: 'installDml' },
      });
    }

    if (!facts.modsDirExists) {
      add({
        id: 'mods-dir',
        group: 'game',
        status: 'error',
        key: 'modsDirMissing',
        title: '缺少 mods 目录',
        detail: '游戏根目录下没有 mods 文件夹，安装会直接失败。',
        fix: '手动新建一个空的 mods 文件夹，或者重新解压一次 DML。',
        action: { kind: 'create-mods-dir', label: '新建 mods 目录', key: 'createModsDir' },
      });
    }

    if (facts.hasDmf) {
      // 注意方向：dmf 出现在 mod_load_order.txt 里是**错**的，不是「没登记」的毛病。
      // DML 在顺序文件头部写明了「不要在列表中包含 BASE 或 DMF，否则游戏会出错」——
      // 框架由加载器自己拉起，列表里再写一次就是重复加载，游戏直接起不来。
      if (facts.dmfRegistered) {
        add({
          id: 'dmf',
          group: 'game',
          status: 'error',
          key: 'dmfRegistered',
          title: 'dmf 被写进了加载顺序，游戏会启动失败',
          detail:
            'mod_load_order.txt 里出现了 dmf。DML 自己会加载框架，列表里再写一次属于重复加载，' +
            '游戏会在启动阶段出错（顺序文件头部第 4 条写的就是这条禁令）。base 同理。',
          fix: '把 dmf 这一行从顺序文件里删掉。模组不需要登记 dmf，DMF 照样生效。',
          action: { kind: 'repair-order', label: '从顺序文件移除 dmf', task: 'reserved', key: 'removeDmf' },
        });
      } else {
        add({
          id: 'dmf',
          group: 'game',
          status: 'ok',
          key: 'dmfOk',
          title: 'Darktide Mod Framework 已就位',
          detail: 'mods/dmf 存在，并且没有写进 mod_load_order.txt —— 这是正确状态，DML 会自己加载它。',
        });
      }
    } else if (!facts.modsDirExists) {
      // mods 目录都没有时不再重复报 DMF 缺失，否则用户会以为要修两件事
    } else {
      add({
        id: 'dmf',
        group: 'game',
        status: 'warn',
        key: 'dmfMissing',
        title: '没有装 Darktide Mod Framework',
        detail: 'mods/dmf 不存在。只装纯 Lua 的小模组能跑，但凡用 DMF 接口的模组都会报错。',
        fix: '去 N 网装 DMF（mod 8），解压到 mods/ 下，并确认它在加载顺序里靠前。',
        action: { kind: 'open-mod-page', label: '去装 DMF', modId: 8, key: 'installDmf' },
      });
    }

    if (!facts.hasToggleScript) {
      add({
        id: 'toggle',
        group: 'game',
        status: 'warn',
        key: 'toggleMissing',
        title: '缺少 toggle_darktide_mods.bat',
        detail: '没有这个脚本就给游戏打不上补丁，模组加载器不会被激活。',
        fix: '从 DML 的压缩包里把 toggle_darktide_mods.bat 补回游戏根目录。',
        action: { kind: 'open-mod-page', label: '重新下载 DML', modId: 19, key: 'redownloadDml' },
      });
    } else if (!facts.hasBundlePatch) {
      add({
        id: 'bundle',
        group: 'game',
        status: 'warn',
        key: 'bundleUnpatched',
        title: '游戏当前没有打补丁',
        detail:
          'bundle_database.data 还是原版（找不到 .bak 备份）。游戏更新会冲掉补丁，这是最常见的一次「昨天还好好的」。',
        fix: '退出游戏，点右上角的「模组」开关打开，或者双击游戏根目录的 toggle_darktide_mods.bat。',
        action: { kind: 'open-game-folder', label: '打开游戏目录', key: 'openGameFolder' },
      });
    } else {
      add({
        id: 'bundle',
        group: 'game',
        status: 'ok',
        key: 'bundlePatched',
        title: '游戏已打补丁',
        detail: 'bundle_database.data 已被替换成带 mod 入口的版本，启动游戏就会加载 mods。',
      });
    }
  }

  /* ---------- 模组与顺序 ---------- */

  if (facts.gamePath && facts.gamePathExists && facts.modsDirExists) {
    if (facts.modCount === 0) {
      add({
        id: 'mods-count',
        group: 'mods',
        status: 'info',
        key: 'modsCountZero',
        title: 'mods 目录里还没有模组',
        detail: '去「发现」页挑几个装上，装完这里就会有内容。',
      });
    } else {
      add({
        id: 'mods-count',
        group: 'mods',
        status: 'ok',
        key: facts.enabledCount === 0 ? 'modsCountNoneEnabled' : 'modsCountOk',
        params: { n: facts.modCount, enabled: facts.enabledCount },
        title: `已安装 ${facts.modCount} 个模组，其中 ${facts.enabledCount} 个启用`,
        detail:
          facts.enabledCount === 0
            ? '全部处于禁用状态，进游戏不会看到任何效果。'
            : '启用中的模组会按加载顺序依次加载。',
        fix: facts.enabledCount === 0 && facts.modCount > 0 ? '到「加载顺序」页打开需要的模组。' : undefined,
        action:
          facts.enabledCount === 0 && facts.modCount > 0
            ? { kind: 'goto', label: '去加载顺序', view: 'order', key: 'gotoOrder' }
            : undefined,
      });
    }

    if (facts.brokenFolders.length > 0) {
      const sample = facts.brokenFolders.slice(0, 3).join('、');
      const more = facts.brokenFolders.length > 3 ? ` 等 ${facts.brokenFolders.length} 个` : '';
      add({
        id: 'broken-folders',
        group: 'mods',
        status: 'warn',
        key: 'brokenFolders',
        params: {
          n: facts.brokenFolders.length,
          sample: facts.brokenFolders.slice(0, 3).join(', '),
          moreCount: facts.brokenFolders.length > 3 ? facts.brokenFolders.length - 3 : 0,
        },
        title: `${facts.brokenFolders.length} 个目录里找不到 .mod 文件`,
        detail: `${sample}${more}。这些目录不会被游戏加载，常见原因是压缩包多套了一层文件夹。`,
        fix: '在「已安装」页确认这些是不是你要的模组；是的话重新装一次，装的时候别手工改目录层级。',
        action: { kind: 'goto', label: '去已安装页', view: 'installed', key: 'gotoInstalled' },
      });
    }

    if (!facts.orderFileExists) {
      add({
        id: 'order-file',
        group: 'mods',
        status: 'warn',
        key: 'orderFileMissing',
        title: '还没有 mod_load_order.txt',
        detail: '顺序文件不存在，任何模组都不会被加载。装第一个模组或手动改一次顺序时会自动生成。',
        fix: '到「加载顺序」页随便启用一个模组，文件就会按 DML 的格式写出来。',
        action: { kind: 'repair-order', label: '按磁盘生成顺序文件', task: 'create', key: 'createOrder' },
      });
    } else {
      add({
        id: 'order-file',
        group: 'mods',
        status: 'ok',
        key: 'orderFileOk',
        params: { size: humanBytes(facts.orderBytes), eol: facts.orderEol },
        title: '加载顺序文件存在',
        detail: `${humanBytes(facts.orderBytes)}，行尾 ${facts.orderEol}（写回时会保持原样）。`,
      });
    }

    if (facts.missingFolders > 0) {
      add({
        id: 'order-missing',
        group: 'mods',
        status: 'error',
        key: 'orderMissing',
        params: { n: facts.missingFolders },
        title: `顺序文件里有 ${facts.missingFolders} 行指向不存在的目录`,
        detail: '这些行会被游戏忽略；如果它们本该是某个模组，说明模组被删了但顺序没同步。',
        fix: '到「加载顺序」页看问题面板，删掉或改对这些行。',
        action: { kind: 'repair-order', label: '清掉失效行', task: 'missing', key: 'cleanOrder' },
      });
    }

    if (facts.unlistedCount > 0) {
      add({
        id: 'order-unlisted',
        group: 'mods',
        status: 'warn',
        key: 'orderUnlisted',
        params: { n: facts.unlistedCount },
        title: `${facts.unlistedCount} 个模组没登记进加载顺序`,
        detail: '目录在，但顺序文件里没有它们的名字，游戏不会加载。base 是 DML 自带的，不计入这里。',
        fix: '到「加载顺序」页把它们加进来，或者在「已安装」页打开开关。',
        action: { kind: 'repair-order', label: '加入顺序文件', task: 'unlisted', key: 'addToOrder' },
      });
    }

    const ruleIssues =
      facts.ruleObsolete + facts.ruleConflicts + facts.ruleMissingRequired + facts.ruleMandatoryNotFirst;
    if (ruleIssues > 0) {
      // 冲突是最硬的：两个互斥模组同时启用，轻则互相覆盖、重则直接崩
      add({
        id: 'rules',
        group: 'mods',
        status: facts.ruleConflicts > 0 ? 'error' : 'warn',
        key: facts.ruleConflicts > 0 ? 'rulesConflict' : 'rulesWarn',
        params: {
          n: facts.ruleConflicts > 0 ? facts.ruleConflicts : ruleIssues,
          conflicts: facts.ruleConflicts,
          obsolete: facts.ruleObsolete,
          missingRequired: facts.ruleMissingRequired,
          mandatory: facts.ruleMandatoryNotFirst,
        },
        title:
          facts.ruleConflicts > 0
            ? `社区规则查出 ${facts.ruleConflicts} 组互相冲突的模组（同时启用着）`
            : `社区规则查出 ${ruleIssues} 处需要注意的搭配`,
        detail: [
          facts.ruleConflicts > 0 ? `${facts.ruleConflicts} 组互斥` : '',
          facts.ruleObsolete > 0 ? `${facts.ruleObsolete} 个已过时` : '',
          facts.ruleMissingRequired > 0 ? `${facts.ruleMissingRequired} 个必装依赖没装` : '',
          facts.ruleMandatoryNotFirst > 0 ? `${facts.ruleMandatoryNotFirst} 个必装模组没排最前` : '',
        ]
          .filter(Boolean)
          .join('，'),
        fix: '这些在本页下面「社区规则检查」里，每一条都有一键禁用 / 去 N 网搜 / 移到最前的按钮。',
        action: { kind: 'goto', label: '查看社区规则', view: 'diag', key: 'gotoRules' },
      });
    } else if (!facts.rulesLoaded) {
      // 没导入规则包 ≠ 检查通过。这里必须单独报一条，否则用户看到「社区规则检查通过」会以为真查过了
      add({
        id: 'rules',
        group: 'mods',
        status: 'info',
        key: 'rulesOff',
        title: '社区规则表还没导入',
        detail:
          '过时模组、互斥冲突、必装前置这几类检查要靠一份社区维护的规则表。程序不附带它，需要点「去下载」取回 JSON 再导入。',
        fix: '设置 → 账号 → 数据源 → 社区规则包，点「去下载」打开上游页面，点右上角「Download raw file」保存 JSON，再用「导入规则包」选进来。',
        action: { kind: 'goto', label: '去导入规则包', view: 'settings', key: 'gotoRulesPack' },
      });
    } else if (facts.modCount > 0) {
      add({
        id: 'rules',
        group: 'mods',
        status: 'ok',
        key: 'rulesOk',
        params: { version: facts.ruleVersion },
        title: '社区规则检查通过',
        detail: `过时模组、互斥冲突、必装依赖、必装前置四类都对过了（规则表 v${facts.ruleVersion}）。`,

      });
    }

    /* 依赖检查（require / load_after / load_before）整块取消了。
     * 理由是实测：这些字段写的是 AML 的内部模块名（改装工具、多键绑定、斯基塔留斯…），
     * 与 mods/ 下的目录名对不上，40 个模组能刷出十几条「依赖 X，但它没有安装」，
     * 全是不用管的假警报。顺序文件层面的问题（重复行、目录不在磁盘、没登记）仍然照报。 */

    if (facts.amlMods > 0) {
      add({
        id: 'aml',
        group: 'mods',
        status: 'info',
        key: 'amlMods',
        params: { n: facts.amlMods },
        title: `检测到 ${facts.amlMods} 个模组写了「加载先后」说明`,
        detail:
          '这些模组在 .mod 文件里标了 require / load_after / load_before，意思是「先加载谁、后加载谁」。' +
          '这类说明是给自动排序模组 AML（Auto Mod Loading and Ordering）用的；没装 AML 时，游戏不会读它，只按 mod_load_order.txt 的顺序加载。',
        fix: '这条只是说明，不需要处理：装了 AML 时由 AML 按这些说明排序；本工具仍以 mod_load_order.txt 里的实际顺序为准。',
      });
    }
  }

  /* ---------- 账号与翻译 ---------- */

  if (!facts.nexusKeySet) {
    add({
      id: 'nexus',
      group: 'account',
      status: 'info',
      key: 'nexusNoKey',
      title: '还没填 Nexus API Key',
      detail: '不填也能用，但发现页会拿不到数据，下载只能走网页。',
      fix: '到「设置」页贴 API Key，点保存会自动校验。',
      action: { kind: 'goto', label: '去填写密钥', view: 'settings', key: 'gotoKey' },
    });
  } else if (facts.accountPremium === false) {
    add({
      id: 'nexus',
      group: 'account',
      status: 'info',
      key: 'nexusFree',
      params: { name: facts.accountName ?? '' },
      title: `Nexus 账号已连接（${facts.accountName ?? '未知'}，免费账号）`,
      detail: '免费账号拿不到直链：点下载会打开 N 网文件页，浏览器下完把压缩包拖进本程序即可安装。',
    });
  } else {
    add({
      id: 'nexus',
      group: 'account',
      status: 'ok',
      key: facts.accountPremium ? 'nexusPremium' : 'nexusOk',
      params: { name: facts.accountName ?? '' },
      title: `Nexus 账号已连接（${facts.accountName ?? '未知'}${facts.accountPremium ? '，高级会员' : ''}）`,
      detail: '发现页、版本列表与直链下载都可用。',
    });
  }

  if (!facts.translateConfigured) {
    // 两条路都可能没准备好：离线看模型下没下完，有道看密钥填没填
    const offline = facts.translateEngine === 'offline';
    add({
      id: 'translate',
      group: 'account',
      status: 'info',
      key: offline ? 'translateNeedModel' : 'translateMissing',
      title: offline ? '离线翻译还没准备好' : '没配自动翻译',
      detail: offline
        ? '离线模型没下载完，模组简介和发现页摘要现在只能看英文。'
        : '配了之后，选中模组时简介会自动显示中文。',
      fix: offline
        ? '到「翻译中心」点「下载模型」（约 114 MB），之后不联网、不花钱。'
        : '到「翻译中心」填有道智云的 appKey / appSecret，保存时会自动测试一次。',
      action: { kind: 'goto', label: '去配置翻译', view: 'translate', key: 'gotoTranslate' },
    });
  } else {
    const offline = facts.translateEngine === 'offline';
    add({
      id: 'translate',
      group: 'account',
      status: facts.translateEnabled ? 'ok' : 'info',
      key: facts.translateEnabled ? (offline ? 'translateOnOffline' : 'translateOn') : 'translateOff',
      title: facts.translateEnabled
        ? offline
          ? '离线翻译已就绪'
          : '自动翻译已开启'
        : '自动翻译已配置但关着',
      detail: facts.translateEnabled
        ? offline
          ? '模型在本机 CPU 上跑，不联网、不花钱；译文缓存在本地，同一个模组不会重复翻。'
          : '译文缓存在本地，同一个模组不会重复请求。'
        : '打开开关后，模组简介会在选中时自动翻成中文。',
    });
  }

  /* ---------- 应用与磁盘 ---------- */

  add({
    id: 'app',
    group: 'app',
    status: facts.packaged ? 'ok' : 'info',
    key: facts.packaged ? 'appPackaged' : 'appDev',
    params: { version: facts.appVersion },
    title: `Darktide Forge ${facts.appVersion}`,
    detail: facts.packaged ? '安装版运行。' : '开发模式运行（源码启动），自动更新在开发模式下不可用。',
  });

  if (facts.diskFreeBytes !== null) {
    const free = facts.diskFreeBytes;
    // 没设游戏目录时，采集的是程序数据所在盘（userData），文案不能跟着说「游戏所在盘」，
    // 否则用户会拿这个数字去和自己的游戏盘对不上。
    const where = facts.gamePath && facts.gamePathExists ? '游戏所在盘' : '程序数据所在盘';
    // 给人看的中文原文之外，另给一个 whereKey 让界面自己翻成对应语言
    const whereKey = facts.gamePath && facts.gamePathExists ? 'game' : 'data';
    if (free < 0.5 * GB) {
      add({
        id: 'disk',
        group: 'app',
        status: 'error',
        key: 'diskFull',
        params: { where: whereKey, free: humanBytes(free) },
        title: '磁盘快满了',
        detail: `${where}只剩 ${humanBytes(free)}。下载和解压都需要临时空间，很可能装到一半失败。`,
        fix: '清出至少 2 GB 再装大模组。',
        action: { kind: 'open-game-folder', label: '打开游戏目录', key: 'openGameFolder' },
      });
    } else if (free < 2 * GB) {
      add({
        id: 'disk',
        group: 'app',
        status: 'warn',
        key: 'diskTight',
        params: { where: whereKey, free: humanBytes(free) },
        title: '磁盘空间偏紧',
        detail: `${where}剩 ${humanBytes(free)}。体积大的模组（含音频的动辄几百 MB）可能不够用。`,
        fix: '装大模组之前先清点空间。',
        action: { kind: 'open-game-folder', label: '打开游戏目录', key: 'openGameFolder' },
      });
    } else {
      add({
        id: 'disk',
        group: 'app',
        status: 'ok',
        key: 'diskOk',
        params: { where: whereKey, free: humanBytes(free) },
        title: '磁盘空间充足',
        detail: `${where}剩 ${humanBytes(free)}。`,
      });
    }
  }

  add({
    id: 'logs',
    group: 'app',
    status: 'ok',
    key: 'logsInfo',
    params: { size: humanBytes(facts.logsBytes), n: facts.trashCount },
    title: '日志与回收站',
    detail: `日志 ${humanBytes(facts.logsBytes)}，回收站里 ${facts.trashCount} 个旧版本目录（卸载和覆盖安装的备份都在这里，随时可以拷回 mods）。`,
  });

  const counts: Record<DiagnoseStatus, number> = { ok: 0, warn: 0, error: 0, info: 0 };
  for (const item of items) counts[item.status]++;

  let headline: string;
  let headlineKey: string;
  let headlineParams: Record<string, string | number>;
  if (counts.error > 0) {
    headline = `${counts.error} 项需要修，模组现在不会全部生效`;
    headlineKey = 'needFix';
    headlineParams = { n: counts.error };
  } else if (counts.warn > 0) {
    headline = `能跑，但有 ${counts.warn} 处会踩坑`;
    headlineKey = 'canRun';
    headlineParams = { n: counts.warn };
  } else {
    headline = '关键项都通过了';
    headlineKey = 'allGood';
    headlineParams = {};
  }

  // 组内顺序按严重程度排：先看要修的，再看通过的
  const weight: Record<DiagnoseStatus, number> = { error: 0, warn: 1, info: 2, ok: 3 };
  items.sort((a, b) => {
    const ga = GROUP_ORDER.indexOf(a.group);
    const gb = GROUP_ORDER.indexOf(b.group);
    if (ga !== gb) return ga - gb;
    return weight[a.status] - weight[b.status];
  });

  return { items, counts, headline, headlineKey, headlineParams };
}

const STATUS_LABEL: Record<DiagnoseStatus, string> = { error: '错误', warn: '提醒', info: '信息', ok: '通过' };

/**
 * 生成可复制的纯文本报告。
 *
 * 里面会带本机路径 —— 排查问题必需，但要让人知道这事儿，所以开头就写明。
 * 不含 API Key / appSecret：这里的 facts 本来就不收这些字段，从源头杜绝。
 */
export function formatDiagnoseReport(facts: DiagnoseFacts, result: DiagnoseResult, at: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  const stamp = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())}`;

  const lines: string[] = [
    `Darktide Forge 诊断报告`,
    `时间 ${stamp} / 版本 ${facts.appVersion} / ${facts.platform} / ${facts.packaged ? '安装版' : '开发模式'}`,
    `${result.headline}（错误 ${result.counts.error} / 提醒 ${result.counts.warn} / 信息 ${result.counts.info} / 通过 ${result.counts.ok}）`,
    '',
    '说明：下面的路径是本机的真实路径，贴到公开场合之前自己看一眼要不要打码。',
  ];

  let lastGroup: DiagnoseGroup | null = null;
  for (const item of result.items) {
    if (item.group !== lastGroup) {
      lines.push('', `【${GROUP_LABEL[item.group]}】`);
      lastGroup = item.group;
    }
    lines.push(`- [${STATUS_LABEL[item.status]}] ${item.title}`);
    if (item.detail) lines.push(`  ${item.detail}`);
    if (item.fix) lines.push(`  处理：${item.fix}`);
  }

  return lines.join('\r\n');
}

