/**
 * 运行期提示（右下角 toast）的中文→英文词典。
 *
 * 为什么不走 key：这些文案散在一百多个调用点上，而且大量是
 * `${mod.folder} 已禁用（顺序文件已备份）` 这种现场拼出来的句子；
 * 逐个改成 t('toast.xxx', {...}) 会把整片逻辑搅乱，还得为每条补两份词条。
 * 这里改成「按中文原句匹配」：调用点一个字不用改，英文环境下面板照常翻。
 *
 * 匹配规则：
 * - 词典键是中文原句，可以用 {0} {1} 占位（对应运行时拼进来的片段）；
 * - 编译成正则时占位变捕获组，句子其余字符按字面量转义（见 textMatch.ts）；
 * - 先按「字面量长度」从长到短试，长句优先，避免「已把 X 移到最前面」
 *   抢走「已把 X 移到 Y 前面」这种更具体的匹配；
 * - 一条都没命中就返回原文 —— 英文界面里出现一句中文，也比弹出空 toast 强。
 */

import { makeMatcher } from './textMatch.ts';

const EN: Record<string, string> = {
  'v{0} 已下载，点顶栏按钮重启安装': 'v{0} downloaded — use the title-bar button to restart and install',
  '{0} 不在加载顺序里': '{0} is not in the load order',
  '{0} 个安装成功，{1} 个失败': '{0} installed, {1} failed',
  '{0} 已卸载，文件夹在回收站：{1}': '{0} uninstalled — the folder is in the trash: {1}',
  '{0} 已自动安装{1}': '{0} installed automatically{1}',
  '{0} 已自动安装并启用': '{0} installed automatically and enabled',
  '{0} 已自动安装（未启用）': '{0} installed automatically (not enabled)',
  '{0} 是 DML 的框架目录，不该出现在加载顺序里':
    '{0} is a DML framework folder and must not appear in the load order',
  '{0} 是 DML 的框架目录，不需要也不能排进加载顺序':
    '{0} is a DML framework folder — it needs no place in the load order and cannot have one',
  '{0} 自动安装失败：{1}': 'Auto-install of {0} failed: {1}',
  '{0}{1} 个有新版本': '{0}{1} have updates',
  '{0}都是最新版本': '{0}everything is up to date',
  '{0}都是最新（另有 {1} 个没 N 网链接：{2}，查不了）':
    '{0}everything is up to date ({1} more have no Nexus link and cannot be checked: {2})',
  '✅ {0} → mods/{1}{2}{3}': '✅ {0} → mods/{1}{2}{3}',
  '❌ {0}：{1}': '❌ {0}: {1}',
  '「{0}」已改名为「{1}」': 'Renamed "{0}" to "{1}"',
  '一个模组最多 12 个分类': 'A mod can carry at most 12 categories',
  '主题已切换：{0}': 'Theme switched: {0}',
  '今天的日志已清空': "Today's log cleared",
  '保存设置失败': 'Failed to save settings',
  '先把 API Key 粘进来': 'Paste your API Key first',
  '写入失败：{0}': 'Write failed: {0}',
  '切换失败：{0}': 'Switch failed: {0}',
  '切换翻译引擎失败': 'Failed to switch the translation engine',
  '启动失败：{0}': 'Launch failed: {0}',
  '复制失败，剪贴板不可用': 'Copy failed — clipboard unavailable',
  '安装失败：{0}': 'Install failed: {0}',
  '安装没有返回任何结果': 'The install returned nothing',
  '已从 {0} 个模组上取下「{1}」': 'Removed "{1}" from {0} mods',
  '已保存 {0} 项改动': 'Saved {0} changes',
  '已保存 {0} 项本机设置': 'Saved {0} local settings',
  '已还原显示名称：回到作者写的原值': 'Display name restored to the author’s original',
  '已还原版本号：回到作者写的原值': 'Version restored to the author’s original',
  '已还原作者：回到作者写的原值': 'Author restored to the author’s original',
  '已还原简介：回到作者写的原值': 'Description restored to the author’s original',
  '已关闭开机自启': 'Launch at startup is off',
  '已删掉 {0} 那一行': 'Removed the {0} line',
  '已删除 {0} 个旧版本目录（{1}）': 'Deleted {0} old version folders ({1})',
  '已删除分类「{0}」': 'Deleted category "{0}"',
  '已加入下载': 'Added to downloads',
  '已去掉重复的模组行': 'Duplicate mod lines removed',
  '已启动游戏，但没打补丁 —— 这一局是原版，模组不会加载':
    'Game launched, but it is not patched — this run is vanilla and no mods will load',
  '已启用 {0}': 'Enabled {0}',
  '已禁用 {0}': 'Disabled {0}',
  '已启用 {0} 个模组（顺序文件已备份）': 'Enabled {0} mods (load order file backed up)',
  '已禁用 {0} 个模组（顺序文件已备份）': 'Disabled {0} mods (load order file backed up)',
  '{0} 已启用（顺序文件已备份）': '{0} enabled (load order file backed up)',
  '{0} 已禁用（顺序文件已备份）': '{0} disabled (load order file backed up)',
  '已在浏览器搜 {0}{1}{2}': 'Searched the web in your browser: {0}{1}{2}',
  '已复制目录名 {0}': 'Copied folder name {0}',
  '已开启：下次登录 Windows 自动启动': 'On — this app will start the next time you log into Windows',
  '已恢复成作者写的信息': "Reverted to the author's own values",
  '已把 {0} 个必装模组移到最前面': 'Moved {0} mandatory mods to the top',
  '已把 {0} 个模组加入顺序文件': 'Added {0} mods to the load order',
  '已把 {0} 从顺序文件移除，不用再登记它': 'Removed {0} from the load order — it needs no entry',
  '已把 {0} 加入顺序文件': 'Added {0} to the load order',
  '已把 {0} 移到 {1} 前面': 'Moved {0} above {1}',
  '已把 {0} 移到最前面': 'Moved {0} to the top',
  '已把 {0} 移到最后面': 'Moved {0} to the bottom',
  '已按 N 网 #{0} 写入 {1} 项信息': 'Filled {1} fields from Nexus #{0}',
  '已按磁盘生成顺序文件（{0} 个模组）': 'Built the load order from disk ({0} mods)',
  '已换成自定义背景图': 'Custom background applied',
  '已接管浏览器下载：{0}': 'Browser download taken over: {0}',
  '已新建分类「{0}」': 'Created category "{0}"',
  '已清掉 {0} 条记录': 'Cleared {0} records',
  '已清掉 {0} 行失效条目': 'Removed {0} dead lines',
  '已清空 {0} 个模组的分类': 'Cleared categories on {0} mods',
  '已清空 {0} 条译文缓存': 'Cleared {0} cached translations',
  '已禁用 {0} 个过时模组（文件还在，随时能开回来）':
    'Disabled {0} obsolete mods (files kept — you can switch them back any time)',
  '已禁用 {0}，冲突解除': 'Disabled {0} — the conflict is gone',
  '已移除模组数据库': 'Mod database removed',
  '已经是最新版本 v{0}': 'Already on the latest version v{0}',
  '已自动关联 {0} 个模组的 N 网页面：{1}{2}': 'Linked the Nexus page for {0} mods: {1}{2}',
  '已记录。开发模式下不写注册表，打包安装后才真正自启':
    'Noted. Dev mode does not touch the registry; auto-start only takes effect in an installed build.',
  '已连接：{0}（{1}）': 'Connected: {0} ({1})',
  '已退出 Nexus 账号，随时可以重新填 Key': 'Signed out of Nexus — you can enter a Key again any time',
  '已选中 {0} 个可操作的模组': '{0} mods selected',
  '已选中 {0} 行': '{0} rows selected',
  '已重新扫描 mods 目录': 'Rescanned the mods folder',
  '开发模式不检查更新，打包安装后才会生效':
    'Dev mode skips update checks; they only work in an installed build',
  '打不开日志目录': 'Could not open the log folder',
  '报告已复制到剪贴板（{0}）': 'Report copied to clipboard ({0})',
  '操作失败：{0}': 'Operation failed: {0}',
  '收到一条来自浏览器的下载请求': 'A download request arrived from the browser',
  '查完 {0} 个都没拿到版本，看下网络或 API Key':
    'Checked {0} mods and got no version for any — check your network or API Key',
  '模组名称翻译失败：{0}': 'Failed to translate the mod name: {0}',
  '正在检查了，稍等…': 'Checking now, hang on…',
  '没拿到文件路径，用「安装模组」按钮选包吧':
    'No file path came back — use the "Install mod" button to pick the archive',
  '没有改动': 'Nothing changed',
  '注意：{0} 个模组搜到多条同名结果，已留空，可在详情里手动挑一个':
    'Note: {0} mods matched several same-name results; left blank — pick one manually in the details',
  '清空缓存失败': 'Failed to clear the cache',
  '游戏目录已保存': 'Game folder saved',
  '界面缩放 {0}%': 'Interface scale {0}%',
  '离线翻译已就绪，之后不再需要联网': 'Offline translation is ready — no network needed from now on',
  '编号 {0} 之前绑在 {1} 上，两个目录指向同一个模组':
    'ID {0} was already bound to {1} — both folders point at the same mod',
  '自动关联失败：{0}': 'Auto-link failed: {0}',
  '自动排序失败：{0}': 'Auto-sort failed: {0}',
  '读取失败：{0}': 'Read failed: {0}',
  '这个任务没有文件，先重新下载': 'This task has no file — download it again first',
  '这个分类已经贴过了': 'That category is already attached',
  '这个模组还没关联 N 网，先点详情里的「关联 N 网」':
    'This mod has no Nexus link yet — use "Link Nexus" in the details first',
  '这个模组还没登记进顺序文件，先到顺序页加上':
    'This mod is not in the load order yet — add it on the Load order page first',
  '这个目录已经不在 mods 里了': 'That folder is no longer in mods',
  '这个编号在 N 网上没有名字 / 作者 / 简介可写':
    'This ID has no name / author / summary on Nexus to copy',
  '顺序页里没有标出来的问题行': 'No flagged issue lines on the Load order page',
  /* 主进程常见回执：错误消息走 IPC 回来时也是中文，这里一并兜住高频的那几条 */
  '应用 ID 和应用密钥都要填': 'Both the app ID and the app secret are required',
  '翻译已关闭，去设置页打开': 'Translation is off — switch it on in Settings',
  '日志还没初始化': 'The log is not initialized yet',
  '拿不到配额': 'Could not read the quota',
  '已收进托盘，双击图标回来': 'Minimized to the tray — double-click the icon to come back',
  '已取消': 'Cancelled',

  /* ---- 主进程回来的回执与报错 ----
   * 主进程的 message 都是中文（日志和诊断报告要一致），
   * 界面上显示时在这里整句翻。没收录的保持中文原文，不会变成空提示。
   */
  '{0} 不该出现在加载顺序里，先把它删掉': '{0} must not appear in the load order — remove it first',
  '{0} 不能出现在加载顺序里，DML 自己会加载它': '{0} cannot appear in the load order — DML loads it itself',
  '{0} 不用加进加载顺序：DML 自己会加载它，写进去游戏会启动失败':
    '{0} needs no load order entry: DML loads it itself, and listing it makes the game fail to start',
  '{0} 是 DML 的框架目录，不能卸载': '{0} is a DML framework folder and cannot be uninstalled',
  '{0} 是 DML 的框架目录，不能卸载。要换版本请直接覆盖安装':
    '{0} is a DML framework folder and cannot be uninstalled. To change version, overwrite-install it.',
  '标签是空的': 'The tag is empty',
  '不认识的修复动作': 'Unknown repair action',
  '不认识的修复类型': 'Unknown repair type',
  '不是合法的 JSON：{0}': 'Not valid JSON: {0}',
  '参数不对': 'Bad parameters',
  '打补丁超时（60 秒），游戏可能在运行或磁盘被占用':
    'Patching timed out (60 s) — the game may still be running or the disk is busy',
  '打不开目录：{0}': 'Cannot open the folder: {0}',
  '读不了这个文件：{0}': 'Cannot read this file: {0}',
  '翻译失败': 'Translation failed',
  '返回里没有账号信息，key 可能不对': 'The response had no account info — the key may be wrong',
  '分类名不能是空的': 'Category name cannot be empty',
  '分类最多 {0} 个': 'At most {0} categories',
  '工具跑完了，但 bundle 状态没变 —— 看下游戏目录是不是只读，或者 Steam 正在校验文件':
    'The tool finished but the bundle state did not change — check whether the game folder is read-only or Steam is verifying files',
  '还没填有道的应用ID与应用密钥': 'The Youdao app ID and app secret are not filled in',
  '还没填有道的应用 ID 与应用密钥': 'The Youdao app ID and app secret are not filled in',
  '还没有日志：用浏览器下载过一次才有记录': 'No log yet — records start after your first browser download',
  '还没有设置游戏目录': 'No game folder set yet',
  '还没有顺序文件，先生成一份': 'No load order file yet — create one first',
  '检查过程中出错：{0}': 'Error while checking: {0}',
  '扩展接收口启动失败：{0}': 'Failed to start the extension receiver: {0}',
  '离线翻译失败：{0}': 'Offline translation failed: {0}',
  '离线模型没有返回译文': 'The offline model returned no translation',
  '连接正常': 'Connected',
  '链接里没有文件编号，去网页挑一个版本下载': 'The link has no file ID — pick a version on the web page',
  '没填 Nexus API Key，拿不到封面图': 'No Nexus API Key, so no cover image',
  '没填 Nexus API Key，暂时只能用本地 info.json 的信息':
    'No Nexus API Key — only local info.json data is available',
  '没有可安装的zip压缩包': 'No installable zip archive',
  '没有可安装的 zip 压缩包': 'No installable zip archive',
  '没有可翻译的文本': 'Nothing to translate',
  '没有可搜索的名字': 'No name to search for',
  '没有选择图片': 'No image selected',
  '没有选中的模组': 'No mods selected',
  '没有选中模组': 'No mod selected',
  '没有要保存的内容': 'Nothing to save',
  '没有要前置的模组': 'No mods to move up',
  '没有要移动的模组': 'No mods to move',
  '没指定分类': 'No category given',
  '模组编号不对': 'Invalid mod ID',
  '模组目录名不合法': 'Invalid mod folder name',
  '目标模组名不合法': 'Invalid target mod name',
  '目标位置不合法': 'Invalid target position',
  '目录名不对': 'Wrong folder name',
  '目录名不合法': 'Invalid folder name',
  '目录名都不合法': 'None of the folder names are valid',
  '跑不起 dtkit-patch：{0}': 'Could not run dtkit-patch: {0}',
  '认不出这个地址。贴暗潮模组页的链接，或者只填编号（模组页地址末尾那个数字）':
    'Cannot read this address. Paste a Darktide mod page link, or just the ID (the number at the end of the URL).',
  '顺序文件里还没有模组': 'The load order has no mods yet',
  '顺序文件已经存在，不需要生成': 'The load order file already exists',
  '文件 {0} MB，超过 64 MB 上限，不像是模组名库':
    'The file is {0} MB, over the 64 MB limit — that does not look like a mod name database',
  '文件不存在': 'The file does not exist',
  '文件夹不存在': 'The folder does not exist',
  '文件夹不在 mods 目录下': 'The folder is not inside mods',
  '文件夹名不合法': 'Invalid folder name',
  '先填 Nexus API Key': 'Enter a Nexus API Key first',
  '先填 Nexus API Key，版本号得问 N 网要': 'Enter a Nexus API Key first — version numbers come from Nexus',
  '先在发现页填 Nexus API Key': 'Enter a Nexus API Key on the Discover page first',
  '新名字不能是空的': 'The new name cannot be empty',
  '选中的目录名都不合法': 'None of the selected folder names are valid',
  '要选 mod_database.json 这种 JSON 文件': 'Pick a JSON file such as mod_database.json',
  '一个版本都没查到，检查 API Key 或网络（也可能是被 Nexus 限流了）':
    'No versions found — check the API Key or your network (Nexus may also be rate-limiting you)',
  '已注册，之后在网站点「Mod Manager Download」会直接进本工具':
    'Registered — "Mod Manager Download" on the site will now come straight into this app',
  '游戏目录已经不存在了': 'The game folder no longer exists',
  '游戏已经在运行了': 'The game is already running',
  '找不到 binaries/Darktide.exe，确认游戏目录选的是根目录':
    'binaries/Darktide.exe not found — make sure the game root folder is selected',
  '找不到 mods/{0}，刷新一下列表': 'mods/{0} not found — refresh the list',
  '找不到扩展目录：开发模式下在仓库的 extension/ 里':
    'Extension folder not found — in dev mode it is under extension/ in the repo',
  '这个分类已经不在了': 'That category is gone',
  '这个分类已经存在了': 'That category already exists',
  '这个模组既没有安装来源记录，info.json 里也没有 N 网链接，去网页上自己挑版本':
    'This mod has no install source and no Nexus link in info.json — pick a version on the web page',
  '这个目录下没有 mods 文件夹，确认选的是游戏根目录':
    'No mods folder here — make sure the game root folder is selected',
  '这个目录已经不在了，刷新一下': 'That folder is gone — refresh',
  '这个任务还没有文件': 'This task has no file yet',
  '这条请求已经不在了，刷新一下列表': 'That request is gone — refresh the list',
  '这条请求已经在队列里了': 'That request is already queued',
  '这些模组都还没有 N 网链接，详情里贴一个就能查到':
    'None of these mods has a Nexus link yet — paste one in the details to check',
  '这张图读不出来，换一张试试（支持 jpg / png / webp / bmp）':
    'Cannot read this image — try another (jpg / png / webp / bmp)',
  '注册失败：可能被杀软拦了，或系统里已有别的 nxm 处理程序':
    'Registration failed — antivirus may have blocked it, or another nxm handler is already registered',
  '作者没挂主文件，去网页上挑一个版本': 'The author has no main file — pick a version on the web page',
  'API Key 是空的': 'The API Key is empty',

  /* ---- 界面侧自己拼的短句：失败回执、开关回执、安装结果 ---- */
  '安装失败': 'Install failed',
  '安装完成': 'Install finished',
  '没有可安装的压缩包': 'No installable archive',
  '检查失败': 'Check failed',
  '检查更新失败': 'Update check failed',
  '扫描失败': 'Scan failed',
  '删除失败': 'Delete failed',
  '卸载失败': 'Uninstall failed',
  '升级失败': 'Upgrade failed',
  '启动失败': 'Launch failed',
  '退出失败': 'Could not quit',
  '打开失败': 'Could not open',
  '打开页面失败': 'Could not open the page',
  '打开搜索失败': 'Could not open the search',
  '打开目录失败': 'Could not open the folder',
  '打不开目录': 'Could not open the folder',
  '打不开文件夹': 'Could not open the folder',
  '目录无效': 'Invalid folder',
  '校验失败': 'Validation failed',
  '切换失败': 'Switching failed',
  '保存失败': 'Failed to save',
  '保存分类失败': 'Failed to save the category',
  '保存外观设置失败': 'Failed to save appearance settings',
  '导入失败': 'Import failed',
  '规则包导入失败': 'Rules pack import failed',
  '规则包已移除，社区规则检查与依赖提示不再显示':
    'Rules pack removed — community rules and dependency hints are gone',
  '修复没有执行': 'The repair did not run',
  '这一步没有成功': 'That step did not succeed',
  '状态没变': 'No change',
  '移动失败': 'Move failed',
  '挪动失败': 'Could not move the mod',
  '前置失败': 'Could not move mods up',
  '自动排序失败': 'Auto-sort failed',
  '自动排序没算出来': 'Auto-sort produced nothing',
  '已经是合理顺序，不用动': 'The order is already fine — nothing to change',
  '顺序没有变化': 'The order did not change',
  '批量操作失败': 'Bulk operation failed',
  '批量卸载失败': 'Bulk uninstall failed',
  '操作失败': 'Operation failed',
  '改名失败': 'Rename failed',
  '新建失败': 'Could not create',
  '新建分类失败': 'Could not create the category',
  '清空失败': 'Clear failed',
  '清空分类失败': 'Could not clear categories',
  '贴分类失败': 'Could not attach the category',
  '移出分类失败': 'Could not remove the category',
  '禁用失败': 'Disable failed',
  '已解除关联': 'Link removed',
  '读取日志失败': 'Could not read the logs',
  '生成报告失败': 'Could not generate the report',
  '离线模型下载失败': 'Could not download the offline model',
  '自动关联没能开始': 'Auto-link could not start',
  '没有可自动关联的模组': 'No mods left to link',
  '已新建 mods 目录': 'Created the mods folder',
  '已打开文件页': 'Opened the file page',
  '已保存手填信息': 'Manual info saved',
  '已经开始下载': 'Download started',
  '已移到最前': 'Moved to the top',
  '已移到最末': 'Moved to the bottom',
  '游戏已启动，模组生效中': 'Game launched — mods are active',
  '已交给 Steam 启动，模组生效中': 'Handed off to Steam — mods are active',
  '模组已启用：现在启动游戏就会加载 mods': 'Mods are on — launching the game now loads mods',
  '模组已关闭：下次启动是原版（模组文件都在，随时可以再打开）':
    'Mods are off — the next launch is vanilla (files stay, you can switch back any time)',
  '已开启：下次启动会自动查一遍更新': 'On — updates are checked automatically on next launch',
  '已关闭自动查更新，需要时点「检查更新」':
    'Automatic update checks are off — use "Check updates" when you need it',
  '已开启：下次启动回到这次停留的页面': 'On — the next launch returns to this page',
  '已关闭：每次启动都从「已安装」进入': 'Off — every launch starts on Installed',
  '已开启：下载完自动安装': 'On — downloads install automatically',
  '已关闭下载后自动安装': 'Auto-install after download is off',
  '已开启：装完自动启用': 'On — new mods are enabled automatically',
  '已关闭：装完只登记，不启用': 'Off — new mods are only registered, not enabled',
  '已开启：点 × 后留在托盘，下载继续': 'On — × keeps the app in the tray and downloads continue',
  '已关闭：点 × 直接退出': 'Off — the × button quits the app',
  '已切到离线翻译，不联网、不花钱': 'Switched to offline translation — no network, no cost',
  '已切到有道智云，注意按次计费': 'Switched to Youdao Cloud — billed per request',
  '已在浏览器打开规则表下载页：点右上角「Download raw file」保存 JSON，再回来导入':
    'Opened the rules table download page — click "Download raw file" to save the JSON, then import it here',
  '已在浏览器打开中文名库下载页：点右上角「Download raw file」保存 JSON，再回来导入':
    'Opened the mod database download page — click "Download raw file" to save the JSON, then import it here',
  '打开下载页失败': 'Could not open the download page',
  '免费账号': 'free tier',
  '高级会员': 'premium',
  '未知原因': 'unknown reason',
  'mods 目录本来就有': 'already in the mods folder',
  '{0} 个模组全部安装完成': 'All {0} mods installed',
  '启用 {0} 失败': 'Failed to enable {0}',
  '禁用 {0} 失败': 'Failed to disable {0}',
  '已关联到 N 网模组 #{0}': 'Linked to Nexus mod #{0}',
  '已在浏览器打开「{0}」的下载页，下载后把压缩包拖进本程序即可安装':
    'Opened the download page for "{0}" in your browser — drag the downloaded archive into this app to install',
  '已导入 {0} 条模组资料': 'Imported {0} mod records',
  '已还原{0}：回到作者写的原值': "Restored {0}: back to the author's original text",
  '已重排 {0} 个模组（顺序文件已备份）': 'Reordered {0} mods (load order backed up)',
  '规则包导入失败：{0}': 'Rules pack import failed: {0}',
  '规则包已导入（v{0}）：{1} 个过时标记、{2} 条排序约束、{3} 对互斥、{4} 条依赖':
    'Rules pack imported (v{0}): {1} obsolete flags, {2} order rules, {3} conflicts, {4} dependencies',
  '规则包已更新到 v{0}': 'Rules pack updated to v{0}',
  '规则包已自动更新到 v{0}': 'Rules pack auto-updated to v{0}',
  '规则包已是最新版本 v{0}': 'Rules pack is already up to date (v{0})',
  '检查规则包更新失败：{0}': 'Rules pack update check failed: {0}',
  '已开启：自动检查规则包更新': 'On — rules pack updates are checked automatically',
  '已关闭自动检查规则包，需要时点「检查更新」':
    'Automatic rules pack checks are off — use "Check for updates" when needed',
  '已在浏览器打开上游规则表页面（GPL-3.0）': 'Opened the upstream rules table page in your browser (GPL-3.0)',
  '打开纠错页面失败': 'Could not open the rule feedback page',
  '打不开纠错页面：{0}': 'Could not open the rule feedback page: {0}',
  '已启用 {0} 个模组（顺序文件已备份），{1} 个不在加载顺序里没动':
    'Enabled {0} mods (load order file backed up); {1} are not in the load order and were left alone',
  '已禁用 {0} 个模组（顺序文件已备份），{1} 个不在加载顺序里没动':
    'Disabled {0} mods (load order file backed up); {1} are not in the load order and were left alone',
  '已启用 {0} 个模组（顺序文件已备份），{1} 个没动':
    'Enabled {0} mods (load order file backed up); {1} left alone',
  '已禁用 {0} 个模组（顺序文件已备份），{1} 个没动':
    'Disabled {0} mods (load order file backed up); {1} left alone',
  '已卸载 {0} 个，文件夹都在回收站': 'Uninstalled {0} — the folders are in the trash',
  '已卸载 {0} 个，文件夹都在回收站；{1} 个没卸掉：{2}{3}':
    'Uninstalled {0} — the folders are in the trash; {1} could not be removed: {2}{3}',
  '已给 {0} 个模组贴上「{1}」': 'Tagged {0} mods with "{1}"',
  '已给 {0} 个模组贴上「{1}」，{2} 个本来就有': 'Tagged {0} mods with "{1}"; {2} already had it',
'找不到 tools/dtkit-patch.exe，没法改补丁状态（重装 DML 会把 tools 目录补回来）': 'tools/dtkit-patch.exe not found, so the patch state cannot be changed (reinstalling DML restores the tools folder)',
  '接口这次没回报配额（响应头里没有 x-rl-*）': 'This response carried no quota info (no x-rl-* headers)',
  '文本为空，跳过翻译': 'Empty text — nothing to translate',
  '没有可安装的压缩包或模组文件夹': 'No installable archive or mod folder',
  '没有选择任何文件': 'No file selected',
  '游戏正在运行，先完全退出再切换（补丁改的是游戏启动时读的数据文件）': 'The game is running — quit it completely before toggling (the patch edits a data file the game reads at launch)',
  '要选一个 JSON 文件': 'Pick a JSON file',
  '规则表不是对象': 'The rules file is not an object',
  '请求超时，检查网络或代理': 'Request timed out — check your network or proxy',
  '还没有填 API Key': 'No API key yet',
  '状态没有需要改的': 'Nothing needed changing',
  '已在浏览器打开文件页，点 Slow download 下载后拖进本程序安装': 'Opened the file page in your browser — click Slow download, then drag the archive into this app',
  '已在浏览器打开 {0} 的下载页，下载完把压缩包拖进本程序即可安装': 'Opened the download page for {0} in your browser — drag the archive into this app once it finishes',
  '服务返回 HTTP {0}': 'The service returned HTTP {0}',
  '网络请求失败：{0}': 'Network request failed: {0}',
  '这个 JSON 里没有任何排序规则，可能选错了文件': 'This JSON has no ordering rules — you may have picked the wrong file',
  '规则表缺少 version 字段': 'The rules file has no version field',
  '返回成功但没有译文': 'It succeeded but returned no translation',
  '响应不是合法 JSON': 'The response is not valid JSON',
  '游戏根目录没有 toggle_darktide_mods.bat，DML 装得不完整，先重新装一遍 DML': 'toggle_darktide_mods.bat is missing from the game root — the DML install is incomplete, reinstall DML first',
  '还没配置应用 ID 与应用密钥': 'The app ID and secret are not configured',
  '{0} 需要 {1}，但 mods 里没有这个目录': '{0} needs {1}, but that folder is not in mods',
  '{0} 需要 {1}，但它当前是禁用状态': '{0} needs {1}, but it is currently disabled',
  '{0} 声明要在 {1} 之后加载，但现在排在它前面': '{0} declares it must load after {1}, but currently comes before it',
  '{0} 希望排在 {1} 之后，但这个目录没装': '{0} wants to load after {1}, but that folder is not installed',
  '{0} 排在 {1} 前面，依赖必须先加载': '{0} comes before {1}; dependencies must load first',
  '{0} 与 {1} 互相 require，两个都不会正常加载': '{0} and {1} require each other — neither will load correctly',
  '{0} 存在于磁盘，但没有登记到加载顺序，不会生效': '{0} is on disk but not registered in the load order, so it will not load',
  '{0} 不能写进加载顺序：DML 自己会加载它，登记后游戏会启动失败': '{0} must not be in the load order — DML loads it itself, and the game fails to start',
  '{0} 已登记，但 mods 目录里没有这个文件夹': '{0} is registered but has no folder in mods',
  '{0} 重复出现在第 {1} 行和第 {2} 行': '{0} appears twice, on line {1} and line {2}',
  '{0} 依赖 {1}，但它没有启用或未安装': '{0} depends on {1}, which is disabled or not installed',
  '{0} 排在 {1} 之前，依赖必须先加载': '{0} comes before {1}; dependencies must load first',
};

/** 把 {n} 点位编译成捕获组，其余字符按字面量转义 */
function compile(zh: string): { re: RegExp; weight: number } {
  let pattern = '';
  let weight = 0;
  let i = 0;
  while (i < zh.length) {
    const slot = /^\{(\d)\}/.exec(zh.slice(i));
    if (slot) {
      pattern += '(.*?)';
      i += slot[0].length;
      continue;
    }
    pattern += zh[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    weight++;
    i++;
  }
  return { re: new RegExp(`^${pattern}$`), weight 
};
}

/** 整句匹配器：词表在 textMatch.ts 里按字面量长度排好自己的顺序 */
const match = makeMatcher(EN);

/**
 * 中文提示 → 英文提示。
 * 命中就返回英文（占位按顺序填回去），没命中原样返回。
 * 传入空串/纯英文时直接返回，省一次正则扫描。
 */
export function tToast(zh: string, lang: string = 'en'): string {
  // 中文界面原样返回：词典是「中文→英文」单向的
  if (lang.toLowerCase().startsWith('zh')) return zh;
  if (!zh || !/[\u4e00-\u9fa5]/.test(zh)) return zh;
  return match(zh) ?? zh;
}

/** 供测试用：词条条数 */
export const TOAST_RULE_COUNT = Object.keys(EN).length;

