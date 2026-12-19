/**
 * 更新日志数据。
 *
 * 为什么放在渲染层而不是各版本的 GitHub Release 里：
 * 1. 离线也要能看 —— 用户点「更新日志」时不该先要求联网；
 * 2. 有新版本时直接按版本号查这张表，不用等 releaseNotes 解析成功；
 * 3. 中英文各写一份，英文界面不会冒出中文。
 *
 * 维护约定：发版时把 GitHub Release 的正文和这里对齐，条目按「新增 / 调整 / 修复」三类写，
 * 面向普通用户、一句话说清「改了什么、对他有什么用」，别写 commit 级别的细节。
 * draft 的那条是还没发出去的改动，发版后把 draft 去掉并改好版本号即可。
 */
export type ChangeKind = 'add' | 'tweak' | 'fix';

export interface ChangeItem {
  kind: ChangeKind;
  zh: string;
  en: string;
}

export interface ChangeVersion {
  version: string;
  /** 发版日期，YYYY-MM-DD */
  date: string;
  /** 还没发布：界面上挂「未发布」标，不参与「当前版本」判断 */
  draft?: boolean;
  items: ChangeItem[];
}

export const CHANGELOG: ChangeVersion[] = [
  {
    version: '0.5.1',
    date: '2026-12-19',
    items: [
      {
        kind: 'fix',
        zh: '自动更新弹窗把更新日志显示成原始 HTML 标签的问题：现在正确按「新增 / 调整 / 修复」分组显示，并去掉末尾的覆盖安装提示。',
        en: 'The update dialog showed raw HTML tags for release notes; changes now group under Added / Changed / Fixed without the trailing upgrade hint.',
      },
    ],
  },
  {
    version: '0.5.0',
    date: '2026-12-19',
    items: [
      {
        kind: 'add',
        zh: '启动游戏前自动检测游戏是否正在运行：运行中按钮显示「游戏运行中」并禁用，退出后自动恢复；连点或 Steam / 启动器拉起前的空窗期也不会重复启动第二份游戏。',
        en: 'Launch guard: the app detects a running Darktide.exe, shows “Game running” and disables the launch button until the game exits; rapid clicks or the window before Steam or the launcher starts the game can no longer open a second copy.',
      },
      {
        kind: 'add',
        zh: '诊断页互斥冲突改成左右双卡片：双方模组图标可点击放大，配中文简介与一键禁用，一眼看清是哪两个模组冲突。',
        en: 'Conflict cards in Diagnostics now show both mods side by side: clickable cover icons that zoom, translated summaries and a quick Disable action make it obvious which two mods clash.',
      },
      {
        kind: 'add',
        zh: '设置页新增分类型缓存清理：可勾选要清理的缓存（封面、N 网详情、翻译、日志等），清理前说明影响并二次确认。',
        en: 'Storage cleanup in Settings: pick which cache types to clear (covers, Nexus details, translations, logs and more), with a clear explanation of what gets removed and a confirmation step.',
      },
      {
        kind: 'add',
        zh: '已安装页新增「手动标记」筛选，只看手动关联 N 网链接的模组；未关联且搜索无结果的模组会明确标出「无结果」。',
        en: 'New Manually linked filter on Installed mods: show only mods whose Nexus link was set by hand; unlinked mods with no search results now carry an explicit No match mark.',
      },
      {
        kind: 'tweak',
        zh: '诊断页冲突模组简介优先显示中文译文，中英混排的旧缓存也能取到中文段；窄窗口下卡片自动纵向排列。',
        en: 'Conflict summaries prefer the Chinese translation, including older mixed Chinese/English cache entries, and the cards stack vertically in narrow windows.',
      },
      {
        kind: 'tweak',
        zh: '未关联模组区分「还没搜过」与「N 网无结果」，后者在列表和详情里都有标记，不再反复自动搜索。',
        en: 'Unlinked mods now distinguish “not searched yet” from “no results on Nexus”, marked in both the list and the details panel so they are not searched over and over.',
      },
      {
        kind: 'tweak',
        zh: '暂时移除社区规则页「发现规则误标或漏标？提交规则纠错」入口，待后续再维护反馈渠道。',
        en: 'Removed the “Report a rule mistake” entry from the community rules section for now; a feedback channel will return later.',
      },
      {
        kind: 'tweak',
        zh: '性能与流畅度：模组扫描结果按修改时间缓存并合并并发请求，安装 / 卸载后自动失效；已安装页与加载顺序页预计算行数据，模组多时滚动、切换和刷新更跟手。',
        en: 'Performance: mod scans are cached by modification time, concurrent scans are merged and installs/uninstalls invalidate the cache; Installed mods and Load order precompute row data so scrolling, switching and refreshing stay responsive with many mods.',
      },
      {
        kind: 'fix',
        zh: '手动禁用模组后跑到「未登记」的问题：顺序文件里的 -- 目录名 禁用行现在始终算作已登记。',
        en: 'A manually disabled mod no longer shows up under Unregistered: -- folder disabled rows in the load order file always count as registered.',
      },
      {
        kind: 'fix',
        zh: '「已标记链接」筛选混入自动补全模组的问题，现在只显示手动关联的 N 网链接。',
        en: 'The Manually linked filter no longer counts auto-filled links and shows only hand-linked Nexus URLs.',
      },
      {
        kind: 'fix',
        zh: '并发读写配置、缓存与加载顺序时可能被旧数据覆盖，以及安装 / 卸载后扫描结果不及时刷新的隐患。',
        en: 'Stale data could overwrite newer settings, caches or load order during concurrent writes, and scan results now refresh promptly after installs or uninstalls.',
      },
    ],
  },
  {
    version: '0.4.0',
    date: '2026-12-17',
    items: [
      { kind: 'add', zh: '加载顺序升级为专业排序：拖拽排序、Ctrl/Shift 多选、移动到指定位置、撤销（最多 30 步）', en: 'Load order got a real sorter: drag and drop, Ctrl/Shift multi-select, move-to, undo (30 steps)' },
      { kind: 'add', zh: '通知中心：标题栏的铃铛能回看这次运行的全部提示，未读带角标', en: 'Notifications: the bell lists every hint from this session, with an unread badge' },
      { kind: 'add', zh: '弹出提示带消失进度条，鼠标停在上面时暂停倒计时', en: 'Toasts show a countdown bar that pauses while you hover it' },
      { kind: 'add', zh: '自动排序会点名是哪个模组缺前置，提示里的关键字高亮显示', en: 'Auto-sort names the mod with missing requirements and highlights the key words' },
      { kind: 'add', zh: '关于页新增更新日志，每个版本改了什么都能翻；有新版本时先摊开这一版的改动再决定下不下载', en: 'Changelog in the About tab: what changed per version, and the new version notes show up before you download' },
      { kind: 'tweak', zh: '标记列从图标改成带颜色的短文字（缺前置 / 有更新 / 顺序不对 / 未关联）', en: 'Status flags are coloured short labels instead of bare icons' },
      { kind: 'tweak', zh: '列表滚动条改为浮动样式，选中行的底色铺满整行；弹窗、按钮的圆角与配色统一', en: 'The list scrollbar floats now, so selected rows paint edge to edge; radii and colours are unified' },
      { kind: 'tweak', zh: '左上角名称改为「暗潮Mod管理器」', en: 'The app calls itself "Darktide mod manager" in the title bar' },
      { kind: 'fix', zh: '点一次「补全 N 网链接」会弹出两条相同提示', en: 'One click on "Fill Nexus links" popped two identical toasts' },
      { kind: 'fix', zh: '发现页的下载按钮落到模组介绍页，没有直接进文件列表', en: 'The download button on Discover opened the mod page instead of its files' },
      { kind: 'fix', zh: '诊断页「去导入规则包」跳到设置的常规页，现在落到账号页并高亮规则包那一行', en: 'Diagnostics\' "Import rules" now jumps to the account tab and highlights the rules row' },
    ],
  },
  {
    version: '0.3.0',
    date: '2026-12-10',
    items: [
      { kind: 'add', zh: '首屏三套引导流程，装完第一次进来能照着走一遍', en: 'Three-step onboarding tour for the first launch' },
      { kind: 'add', zh: '模组分类管理：可自定义分类，右键把选中的模组归进去', en: 'Custom categories: right-click to file selected mods into a category' },
      { kind: 'add', zh: '中文名库与离线翻译，英文模组也能用中文看简介', en: 'Chinese-name library and offline translation for mod descriptions' },
      { kind: 'add', zh: '支持 zip / 7z / rar / tar 安装包，拖进来就能装', en: 'Install from zip / 7z / rar / tar, including drag and drop' },
      { kind: 'tweak', zh: '图标系统换成统一线性图标，圆角与配色收敛为一套设计令牌', en: 'Unified line icons, radii and colour tokens across the whole UI' },
      { kind: 'tweak', zh: '社区规则表不再内嵌，改为在账号页自行导入', en: 'The community rule table is imported by the user on the Account tab' },
      { kind: 'fix', zh: '安装时能认出 Darktide Mod Loader，装到游戏根目录而不是 mods', en: 'Darktide Mod Loader is recognised and installed at the game root, not in mods' },
      { kind: 'fix', zh: '英文界面残留中文的地方清了一遍', en: 'Removed leftover Chinese strings from the English UI' },
    ],
  },
  {
    version: '0.2.0',
    date: '2026-12-06',
    items: [
      { kind: 'add', zh: '首次开源：源码、构建脚本与文档一起放到 GitHub', en: 'First open-source release: source, build scripts and docs on GitHub' },
      { kind: 'add', zh: '完整中英双语界面，可跟随系统语言', en: 'Full Chinese/English UI that follows the system language' },
      { kind: 'add', zh: 'N 网账号接入：搜索、下载、更新检查与配额显示', en: 'Nexus account: search, downloads, update checks and quota' },
      { kind: 'add', zh: '加载顺序可视化编辑，带前置依赖提示', en: 'Visual load-order editing with requirement hints' },
      { kind: 'tweak', zh: '安装前先做一遍体检，把冲突和覆盖项摊开给你看', en: 'A pre-install check lists conflicts and overrides before writing anything' },
    ],
  },
  {
    version: '0.1.0',
    date: '2026-11-28',
    items: [
      { kind: 'add', zh: '第一个可用版本：扫描 mods 目录、启停模组、读写 mod_load_order.txt', en: 'First usable build: scan the mods folder, toggle mods, read and write mod_load_order.txt' },
      { kind: 'add', zh: '按名称搜索、按状态筛选、按作者与文件夹排序', en: 'Search by name, filter by state, sort by author and folder' },
      { kind: 'tweak', zh: '写盘前自动备份，改坏了能从 .bak 还原', en: 'Writes are backed up first, so a bad edit can be restored from .bak' },
    ],
  },
];

/** 版本号比较用的小工具：只认 x.y.z 三段数字，够用且不受 tag 前缀干扰 */
function versionParts(v: string): number[] {
  return String(v)
    .replace(/^v/i, '')
    .split(/[.-]/)
    .map((n) => Number.parseInt(n, 10))
    .map((n) => (Number.isFinite(n) ? n : 0));
}

/** a > b 返回正数，相等返回 0 */
export function compareVersion(a: string, b: string): number {
  const pa = versionParts(a);
  const pb = versionParts(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** 按版本号倒序，草稿条目排在它该有的位置上（0.3.1 在 0.3.0 前面） */
export function changelogSorted(): ChangeVersion[] {
  return [...CHANGELOG].sort((a, b) => compareVersion(b.version, a.version));
}

export function changelogOf(version: string): ChangeVersion | null {
  const target = String(version).replace(/^v/i, '');
  return CHANGELOG.find((e) => e.version === target) ?? null;
}

const KIND_BY_PREFIX: { re: RegExp; kind: ChangeKind }[] = [
  { re: /^(新增|添加|新功能|add(ed)?|new|feature)[:：\s]?/i, kind: 'add' },
  { re: /^(调整|优化|改进|变更|change[d]?|tweak|improve(d)?|update[d]?)[:：\s]?/i, kind: 'tweak' },
  { re: /^(修复|修正|解决|fix(ed)?|bugfix)[:：\s]?/i, kind: 'fix' },
];

const KIND_BY_HEADING: { re: RegExp; kind: ChangeKind }[] = [
  { re: /^(新增|新功能|features?)[:：]?$/i, kind: 'add' },
  { re: /^(调整|优化|改进|变更|changes?|improvements?)[:：]?$/i, kind: 'tweak' },
  { re: /^(修复|修正|fixes|bug ?fixes?)[:：]?$/i, kind: 'fix' },
];

function decodeEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos|nbsp);/gi, (match, entity: string) => {
    const name = entity.toLowerCase();
    if (name === 'amp') return '&';
    if (name === 'lt') return '<';
    if (name === 'gt') return '>';
    if (name === 'quot') return '"';
    if (name === 'apos') return "'";
    if (name === 'nbsp') return ' ';
    if (name.startsWith('#')) {
      const hex = name.startsWith('#x');
      const code = Number.parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10);
      if (code >= 0 && code <= 0x10ffff) return String.fromCodePoint(code);
    }
    return match;
  });
}

/**
 * electron-updater 的 GitHub provider 从 releases.atom 取 releaseNotes，
 * 拿到的不是 Markdown 而是 GitHub 渲染后的 HTML（<h3>新增</h3><ul><li>…</li></ul>）。
 * 这里先按块级标签还原成带小标题和列表符的逐行文本，再交给同一套规则解析。
 */
function htmlReleaseToLines(raw: string): string[] {
  let html = decodeEntities(raw);
  // 「---」是发版说明后的覆盖安装提示，不算更新条目
  const ruleAt = html.search(/<hr\b[^>]*\/?>/i);
  if (ruleAt >= 0) html = html.slice(0, ruleAt);
  html = html
    .replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, _level: string, inner: string) => `\n### ${inner.replace(/<[^>]+>/g, '')}\n`)
    .replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_, inner: string) => `\n- ${inner.replace(/<[^>]+>/g, '')}\n`)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|ul|ol)\s*>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  return html
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/**
 * 把 GitHub Release 正文（Markdown 或 atom feed 的 HTML）拆成条目。
 *
 * 发布时我们按「### 新增 / ### 调整 / ### 修复」加分条写，所以这里认三种线索：
 * 小标题切换当前分类、行首关键字决定单条分类、其余分条归到「调整」。
 * 不追求完整 Markdown 解析 —— 画不出粗体链接反而更整齐，正文按纯文本显示。
 */
export function parseReleaseNotes(raw: string, fallbackKind: ChangeKind = 'tweak'): ChangeItem[] {
  const source = String(raw ?? '');
  const isHtml = /<(?:h[1-6]|ul|ol|li|p|br|hr)\b[^>]*>/i.test(source);
  const lines = isHtml ? htmlReleaseToLines(source) : source.split(/\r?\n/);
  const out: ChangeItem[] = [];
  let current: ChangeKind = fallbackKind;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (!isHtml && /^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) break; // 覆盖安装提示分隔线，后面的段落不算条目
    const text = trimmed.replace(/^#+\s*/, '').replace(/^[-*•]\s*/, '').trim();
    if (!text) continue;
    // 小标题：只切分类，自己不占一条
    const heading = KIND_BY_HEADING.find((h) => h.re.test(text));
    if (heading && text.length <= 8) {
      current = heading.kind;
      continue;
    }
    if (/^#{1,6}\s/.test(trimmed)) continue; // 版本号之类的大标题丢掉
    let kind = current;
    let body = text;
    for (const p of KIND_BY_PREFIX) {
      if (p.re.test(text)) {
        kind = p.kind;
        body = text.replace(p.re, '').trim();
        break;
      }
    }
    if (!body) continue;
    out.push({ kind, zh: body, en: body });
  }
  return out;
}