[center][size=6][b]Darktide Forge / 暗潮模组工坊[/b][/size]
[size=4]《战锤 40K：暗潮》桌面模组管理器[/size]
[size=2]v0.1.0 · Windows 10/11 x64 · 中文界面 / English UI[/size][/center]

[line]

[size=5][b]这是什么[/b][/size]
Darktide Forge 是一个独立的 Windows 程序，管的是你已经放进 [font=Courier New]mods[/font] 目录的模组：列出来、开关、排加载顺序、按社区规则查冲突，进游戏之前把问题先摆出来。

它[b]不[/b]分发模组文件，[b]不[/b]改模组目录里的任何文件，也[b]不[/b]绕过 N 网下载。图片、分类、自定义显示名、译文这些设置，全部存在自己的 [font=Courier New]C:\Users\<you>\AppData\Roaming\darktide-forge[/font] 里。

[size=5][b]功能[/b][/size]

[b]已安装模组[/b]
[list]
[*]一行一个模组：状态、名称、目录、当前版本、最新版本、作者、顺序位次、大小。
[*]单个开关、批量启用/禁用，按「可更新 / 已启用 / 已禁用 / 未登记」筛选。
[*]按名称、作者、文件夹搜索；可自建分类与标签分组。
[*]右侧详情：封面、简介、N 网链接、本地路径与快捷操作。
[*]支持 [font=Courier New].zip / .7z / .rar / .tar[/font] 安装；覆盖安装时旧目录进内置回收站，不直接删除。
[/list]

[img]PASTE_IMAGE_URL_01[/img]

[b]加载顺序[/b]
[list]
[*]拖拽换位，或一键置顶/置底。
[*]Ctrl / Shift 多选后可整组移动、整组启停。
[*]就地写回 [font=Courier New]mod_load_order.txt[/font]，保留原文件的行尾格式。
[*]「自动排序」按社区规则（v4.0.0）：过时模组、互斥冲突、必装依赖、必装前置四类。
[*]dmf / base 永不写进顺序文件，由加载器自己处理。
[/list]

[img]PASTE_IMAGE_URL_02[/img]

[b]诊断[/b]
[list]
[*]游戏与加载器：目录可读、DML 已安装、DMF 就位、[font=Courier New]bundle_database.data[/font] 已打补丁。
[*]模组与加载顺序：顺序文件是否存在、重复行、指向不存在目录的行、依赖关系。
[*]账号与翻译：Nexus 账号状态、翻译引擎状态。
[*]应用与磁盘：版本、游戏盘剩余空间、日志与回收站占用。
[*]带修复动作的检查项，右侧直接给按钮。
[/list]

[img]PASTE_IMAGE_URL_03[/img]

[b]翻译（可选）[/b]
[list]
[*]英文模组名与简介翻成中文。
[*]默认引擎完全离线：约 114 MB 的模型跑在本机 CPU 上，不联网、不花钱、不上传。
[*]已有有道密钥的话，也可以切到云端引擎。
[*]英文界面下一律显示作者原文，不发请求、不消耗额度。
[/list]

[img]PASTE_IMAGE_URL_04[/img]

[b]本机显示信息（不动文件）[/b]
[list]
[*]可以给模组改名、改作者、改简介、补一个作者没写的版本号——只改你在本机看到的样子。
[*]存在 [font=Courier New]mod-overrides.json[/font] 里；改名后目录、文件、更新都不受影响，点一下「还原」回到作者原值。
[*]列表上改过名的模组带一个小「自定」标记，鼠标悬停能看作者原名。
[/list]

[b]其他[/b]
[list]
[*]暗色界面，六套主题色，可换壁纸、可缩放。
[*]托盘图标、可选开机自启、启动游戏 / 打开游戏目录。
[*]注册 [font=Courier New]nxm://[/font] 协议，N 网「Mod manager download」按钮会把对应文件页交给浏览器。
[*]完全开源（MIT）：[url=https://github.com/zl15935388145/darktide-forge]github.com/zl15935388145/darktide-forge[/url]。
[*]中英双语界面，随时切换。
[/list]

[line]

[size=5][b]运行要求[/b][/size]
[list]
[*]Windows 10 / 11，64 位。
[*]《战锤 40K：暗潮》（Steam 版）。
[*]已安装并打好补丁的 [url=https://www.nexusmods.com/warhammer40kdarktide/mods/19]Darktide Mod Loader[/url] 与 [url=https://www.nexusmods.com/warhammer40kdarktide/mods/8]Darktide Mod Framework[/url]——这个工具管模组，不替你装加载器。
[*]Nexus 账号可选：不登录也能管模组，只是元信息与封面拿不到。
[/list]

[size=5][b]安装[/b][/size]
[list=1]
[*]下载并运行 [font=Courier New]Darktide-Forge-0.1.0-setup.exe[/font]。这个版本没有代码签名，SmartScreen 会提示一次，点「更多信息 → 仍要运行」。
[*]首次启动选择暗潮游戏目录（含 [font=Courier New]mods\[/font] 的那层），或者让它自己找 Steam 安装位置。
[*]点「重新扫描」，模组就出来了；开开关、拖顺序，然后「启动游戏」。
[/list]

[size=5][b]说明[/b][/size]
[list]
[*][b]未签名。[/b]还没有代码签名证书，首次运行会被 SmartScreen 拦一次。
[*][b]不做下载。[/b]程序本身不下载模组文件，也不绕过 N 网：点下载按钮是用系统浏览器打开文件页，下完把压缩包拖进窗口安装。
[*][b]数据全在本地。[/b]不上传任何东西。唯一的网络访问是 N 网元信息/封面（登录账号时）和可选的翻译模型下载。
[*][b]备份。[/b]被覆盖的模组目录进应用内回收站，旧版本在你清空之前一直留着。
[/list]

[size=5][b]鸣谢[/b][/size]
[list]
[*]Darktide Mod Loader 与 Darktide Mod Framework——没有它们这一切都不成立。
[*]暗潮模组社区：加载顺序规则与冲突清单来自社区整理。
[*]Nexus Mods API：元信息与封面。
[*]transformers.js + onnxruntime：离线翻译模型。
[*]7-Zip（LGPL）：解压压缩包，许可证随安装包附带。
[/list]

[size=5][b]反馈[/b][/size]
问题与建议发在 Posts 页，或本页链接的 issue 区。请带上 Windows 版本、标题栏里的程序版本，以及诊断页的结论——能省一轮来回。
