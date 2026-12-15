# Darktide Forge / 暗潮模组工坊

《战锤 40K：暗潮》桌面模组管理器

v0.3.0 · Windows 10/11 x64 · 中文界面 / English UI

> **非官方工具。** 本项目是个人开发的社区工具，与 Fatshark、Games Workshop、Nexus Mods 没有任何隶属、授权或背书关系。《战锤 40K：暗潮》及相关名称、标识归各自权利人所有；程序里显示的模组名称、简介与封面属于各模组作者，仅在本机展示，不随本程序分发。

## 界面

*截图用的是演示配置：十二个虚构模组、自制的占位封面，所以仓库里没有一张第三方模组素材。程序本身完整支持英文界面，这里展示中文版是因为作者日常就用这个。*

**已安装模组**：`mods/` 里的东西一张表看完——每行的状态标记、当前与最新版本、作者、顺序位次、大小，右侧是封面、简介与文件数。

![已安装模组](screenshots/01-installed.jpg)

**加载顺序**：拖一行换位，Ctrl / Shift 拖一整组，或者用行尾的 `⋯` 直接置顶/置底。躺在磁盘上却没写进顺序文件的模组列在右侧，点一下「加入顺序」就补上。

![加载顺序](screenshots/02-load-order.jpg)

**诊断**：游戏目录、加载器、框架、顺序文件、磁盘，四十来项挨个查。每一条都说清哪里不对、为什么会出问题，能自动修的直接给按钮。

![诊断](screenshots/03-diagnostics.jpg)

**翻译中心**：英译中的模型跑在本机 CPU 上，不用密钥、不占配额、不上传任何内容；想用云端可以切有道。译文落盘缓存，同一段文字不会翻第二次。

![翻译中心](screenshots/04-translation.jpg)

## 这是什么

Darktide Forge 是一个独立的 Windows 程序，管的是你已经放进 `mods` 目录的模组：列出来、开关、排加载顺序、按社区规则查冲突，进游戏之前把问题先摆出来。

它**不**分发模组文件，**不**改模组目录里的任何文件，也**不**绕过 N 网下载。图片、分类、自定义显示名、译文这些设置，全部存在自己的 `C:\Users\<you>\AppData\Roaming\darktide-forge` 里。

## 功能

### 已安装模组

- 一行一个模组：状态、名称、目录、当前版本、最新版本、作者、顺序位次、大小。
- 单个开关、批量启用/禁用，按「可更新 / 已启用 / 已禁用 / 未登记」筛选。
- 按名称、作者、文件夹搜索；可自建分类与标签分组。
- 右侧详情：封面、简介、N 网链接、本地路径与快捷操作。
- 支持 `.zip` / `.7z` / `.rar` / `.tar` **以及模组文件夹**安装；整合包里「一大堆文件夹」也能整包拖进来，自动认出里面的模组。覆盖安装时旧目录进内置回收站，不直接删除。

### 加载顺序

- 拖拽换位，或一键置顶/置底。
- Ctrl / Shift 多选后可整组移动、整组启停。
- 就地写回 `mod_load_order.txt`，保留原文件的行尾格式。
- 「自动排序」按社区规则（v4.0.0）：过时模组、互斥冲突、必装依赖、必装前置四类。
- `dmf` / `base` 永不写进顺序文件，由加载器自己处理。

### 诊断

- 游戏与加载器：目录可读、DML 已安装、DMF 就位、`bundle_database.data` 已打补丁。
- 模组与加载顺序：顺序文件是否存在、重复行、指向不存在目录的行、依赖关系。
- 账号与翻译：Nexus 账号状态、翻译引擎状态。
- 应用与磁盘：版本、游戏盘剩余空间、日志与回收站占用。
- 带修复动作的检查项，右侧直接给按钮。

### 翻译（可选）

- 英文模组名与简介翻成中文。
- 默认引擎完全离线：约 114 MB 的模型跑在本机 CPU 上，不联网、不花钱、不上传。
- 已有有道密钥的话，也可以切到云端引擎。
- 英文界面下一律显示作者原文，不发请求、不消耗额度。

### 本机显示信息（不动文件）

- 可以给模组改名、改作者、改简介、补一个作者没写的版本号——只改你在本机看到的样子。
- 存在 `mod-overrides.json` 里；改名后目录、文件、更新都不受影响，点一下「还原」回到作者原值。
- 列表上改过名的模组带一个小「自定」标记，鼠标悬停能看作者原名。

### 其他

- 暗色界面，六套主题色，可换壁纸、可缩放。
- 托盘图标、可选开机自启、启动游戏 / 打开游戏目录。
- 注册 `nxm://` 协议，N 网「Mod manager download」按钮会把对应文件页交给浏览器。
- 完全开源（MIT）。
- 中英双语界面，随时切换。

## 运行要求

- Windows 10 / 11，64 位。
- 《战锤 40K：暗潮》（Steam 版）。
- 已安装并打好补丁的 [Darktide Mod Loader](https://www.nexusmods.com/warhammer40kdarktide/mods/19) 与 [Darktide Mod Framework](https://www.nexusmods.com/warhammer40kdarktide/mods/8)——这个工具管模组，不替你装加载器。
- Nexus 账号可选：不登录也能管模组，只是元信息与封面拿不到。

## 安装

1. 下载并运行 `Darktide-Forge-0.3.0-setup.exe`。这个版本没有代码签名，SmartScreen 会提示一次，点「更多信息 → 仍要运行」。
2. 首次启动选择暗潮游戏目录（含 `mods\` 的那层），或者让它自己找 Steam 安装位置。
3. 点「重新扫描」，模组就出来了；开开关、拖顺序，然后「启动游戏」。

## 说明

- **未签名。** 还没有代码签名证书，首次运行会被 SmartScreen 拦一次。
- **不做下载。** 程序本身不下载模组文件，也不绕过 N 网：点下载按钮是用系统浏览器打开文件页，下完把压缩包拖进窗口安装。
- **数据全在本地。** 不上传任何东西。唯一的网络访问是 N 网元信息/封面（登录账号时）和可选的翻译模型下载。
- **备份。** 被覆盖的模组目录进应用内回收站，旧版本在你清空之前一直留着。

## 从源码构建

```powershell
npm ci
npm run typecheck
npm test
npm run dist
```

产物在 `release\`：`Darktide-Forge-0.3.0-setup.exe`。

打包时 `scripts/afterPack.cjs` 会给 exe 翻一遍 Electron fuses：打开 asar 完整性校验和「只从 app.asar 加载」，关掉 `ELECTRON_RUN_AS_NODE`、`NODE_OPTIONS`、`--inspect` 三个调试入口，Cookie 落盘加密。效果是：把 `resources\app.asar` 解开改完再塞回去，程序直接启动失败（`Integrity check failed for asar archive`）。这是防篡改，不是防解包——JS 解出来照样能读。从没翻过 fuses 的旧版本升级上来，N 网账号会掉一次登录（旧 Cookie 是明文存的，加密后读不到）。

## 第三方组件与数据来源

随安装包一起分发的：

- Electron、Vue 3、naive-ui、vue-i18n、fflate、electron-updater（均为 MIT）
- Transformers.js（Apache-2.0）+ ONNX Runtime（MIT）：离线翻译运行时
- 7-Zip `7za.exe`（LGPL-2.1）：独立可执行文件放在 `resources\7z`，许可证随包附带

只在运行时获取、本程序不再分发的：

- **离线翻译模型**：Helsinki-NLP opus-mt 英译中（CC-BY 4.0），首次使用时下载到 `%APPDATA%\darktide-forge\offline-model`
- **N 网 API / 有道翻译 API**：用你自己的密钥调用；模组元信息与封面只缓存在本机，不进入任何发行包
- **Darktide Mod Loader / Darktide Mod Framework**：由你自己安装的运行时依赖，本程序不打包它们的代码，也不打包被改过的 bundle 数据

程序内使用的社区数据：

- **加载顺序规则**：来自社区维护、随 Servo-Modquisitor（xsSplater，Nexus #139）分发的规则清单。这里只保留事实性字段（模组目录名、排序约束、互斥组合、依赖关系），**没有复制上游的任何说明文字**，冲突提示的中文由 `core/modRules.ts` 自己拼。具体范围见 `src/core/data/darktide-rules.ts` 文件头。
- **模组数据库**（`mod_database.json`）：不随包分发。想直接显示中文名与作者，请自己在设置页导入那份 JSON。

## 鸣谢

- Darktide Mod Loader 与 Darktide Mod Framework——没有它们这一切都不成立。
- 暗潮模组社区：加载顺序规则与冲突清单来自社区整理。
- Nexus Mods API：元信息与封面。
- transformers.js + onnxruntime：离线翻译运行时；模型为 Helsinki-NLP opus-mt（CC-BY 4.0）。
- 7-Zip（LGPL）：解压压缩包，许可证随安装包附带。

## 许可

本程序源码与自带素材以 MIT 发布，见 [LICENSE](LICENSE)；随包的 `7za.exe` 仍为 LGPL-2.1。游戏名称、商标与模组素材归各自权利人所有，MIT 只覆盖本项目自己的代码与素材。

## 反馈

问题与建议发在 N 网的 Posts 页，或本页链接的 issue 区。请带上 Windows 版本、标题栏里的程序版本，以及诊断页的结论——能省一轮来回。