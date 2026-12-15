# Darktide Forge / 暗潮模组工坊

《战锤 40K：暗潮》桌面模组管理器

v0.1.0 · Windows 10/11 x64 · 中文界面 / English UI

**简体中文** | [English](README.en.md)

![](images/banner.png)

## 这是什么

Darktide Forge 是一个独立的 Windows 程序，管的是你已经放进 `mods` 目录的模组：列出来、开关、排加载顺序、按社区规则查冲突，进游戏之前把问题先摆出来。

它**不**分发模组文件，**不**改模组目录里的任何文件，也**不**绕过 N 网下载。图片、分类、自定义显示名、译文这些设置，全部存在自己的 `C:\Users\<you>\AppData\Roaming\darktide-forge` 里。

界面做成电子表格：列排序、Ctrl/Shift 多选、右键级联菜单——四十个模组要按版本排队的时候，卡片流给不了这个。

## 下载

[Releases](https://github.com/zl15935388145/darktide-forge/releases) 里取 `Darktide-Forge-0.1.0-setup.exe`。未签名，SmartScreen 会提示一次。

## 功能

### 已安装模组

- 一行一个模组：状态、名称、目录、当前版本、最新版本、作者、顺序位次、大小。
- 单个开关、批量启用/禁用，按「可更新 / 已启用 / 已禁用 / 未登记」筛选。
- 按名称、作者、文件夹搜索；可自建分类与标签分组。
- 右侧详情：封面、简介、N 网链接、本地路径与快捷操作。
- 支持 `.zip` / `.7z` / `.rar` / `.tar` 安装；覆盖安装时旧目录进内置回收站，不直接删除。

![](images/zh/01-installed.png)

### 加载顺序

- 拖拽换位，或一键置顶/置底。
- Ctrl / Shift 多选后可整组移动、整组启停。
- 就地写回 `mod_load_order.txt`，保留原文件的行尾格式。
- 「自动排序」按社区规则（v4.0.0）：过时模组、互斥冲突、必装依赖、必装前置四类。
- `dmf` / `base` 永不写进顺序文件，由加载器自己处理。

![](images/zh/02-load-order.png)

### 诊断

- 游戏与加载器：目录可读、DML 已安装、DMF 就位、`bundle_database.data` 已打补丁。
- 模组与加载顺序：顺序文件是否存在、重复行、指向不存在目录的行、依赖关系。
- 账号与翻译：Nexus 账号状态、翻译引擎状态。
- 应用与磁盘：版本、游戏盘剩余空间、日志与回收站占用。
- 带修复动作的检查项，右侧直接给按钮。

![](images/zh/03-diagnostics.png)

### 翻译（可选）

- 英文模组名与简介翻成中文。
- 默认引擎完全离线：约 114 MB 的模型跑在本机 CPU 上，不联网、不花钱、不上传。
- 已有有道密钥的话，也可以切到云端引擎。
- 英文界面下一律显示作者原文，不发请求、不消耗额度。

![](images/zh/04-translation.png)

### 本机显示信息（不动文件）

- 可以给模组改名、改作者、改简介、补一个作者没写的版本号——只改你在本机看到的样子。
- 存在 `mod-overrides.json` 里；改名后目录、文件、更新都不受影响，点一下「还原」回到作者原值。
- 列表上改过名的模组带一个小「自定」标记，鼠标悬停能看作者原名。

### 其他

- 暗色界面，六套主题色，可换壁纸、可缩放。
- 托盘图标、可选开机自启、启动游戏 / 打开游戏目录。
- 注册 `nxm://` 协议，N 网点「Mod manager download」会把对应文件页交给浏览器。
- 完全开源（MIT）。
- 中英双语界面，随时切换。

## 从哪拿模组

程序本身**不下载**模组文件，也不绕过 N 网：

- 点下载按钮 → 系统浏览器打开该模组的文件页。
- `nxm://` 链接 → 收进「待安装」小列表，点开同样是浏览器。
- 压缩包下好后拖进窗口安装，`zip` / `7z` / `rar` / `tar` 都支持，7z 走随包的 7-Zip CLI。

## 运行要求

- Windows 10 / 11，64 位。
- 《战锤 40K：暗潮》（Steam 版）。
- 已安装并打好补丁的 [Darktide Mod Loader](https://www.nexusmods.com/warhammer40kdarktide/mods/19) 与 [Darktide Mod Framework](https://www.nexusmods.com/warhammer40kdarktide/mods/8)——这个工具管模组，不替你装加载器。
- Nexus 账号可选：不登录也能管模组，只是元信息与封面拿不到。

## 安装

1. 下载并运行 `Darktide-Forge-0.1.0-setup.exe`。这个版本没有代码签名，SmartScreen 会提示一次，点「更多信息 → 仍要运行」。
2. 首次启动选择暗潮游戏目录（含 `mods\` 的那层），或者让它自己找 Steam 安装位置。
3. 点「重新扫描」，模组就出来了；开开关、拖顺序，然后「启动游戏」。

## 说明

- **未签名。** 还没有代码签名证书，首次运行会被 SmartScreen 拦一次。
- **不做下载。** 见上一节。
- **数据全在本地。** N 网 API Key、有道密钥和全部设置只存在 `%APPDATA%\darktide-forge\settings.json`，不会被编译进 exe，安装包里也不含任何密钥；日志写入前会打码，无遥测。
- **备份。** 被覆盖的模组目录进应用内回收站，旧版本在你清空之前一直留着。

## 从源码构建

```powershell
npm ci
npm run typecheck
npm test
npm run dist
```

产物在 `release\`：`Darktide-Forge-0.1.0-setup.exe`。

技术栈：Electron 33 + Vue 3.5 + TypeScript 5.7 + naive-ui，打包 electron-builder（NSIS），测试用 `node:test`（348 条）。

## 目录结构

```
src/
  core/       纯 TS 逻辑（零 Electron）：扫描、安装、加载顺序、社区规则、N 网客户端、更新、翻译
  main/       主进程：窗口、IPC、设置、日志、更新器、7-Zip 桥
  preload/    contextBridge 白名单（contextIsolation 开，nodeIntegration 关）
  renderer/   Vue 3 界面（App.vue、中英文案、主题）
  test/       node:test 用例
vendor/7z/    7za.exe + LGPL 许可证，作为 extraResources 随包
```

## 鸣谢

- Darktide Mod Loader 与 Darktide Mod Framework——没有它们这一切都不成立。
- 暗潮模组社区：加载顺序规则与冲突清单来自社区整理。
- Nexus Mods API：元信息与封面。
- transformers.js + onnxruntime：离线翻译模型。
- 7-Zip（LGPL）：解压压缩包，许可证随安装包附带。

## 许可

MIT，见 [LICENSE](https://github.com/zl15935388145/darktide-forge/blob/main/LICENSE)（源码仓库在 Gitee，此处仅保留 README 与发布）。

## 反馈

问题与建议发在 N 网的 Posts 页，或本仓库的 issue。请带上 Windows 版本、标题栏里的程序版本，以及诊断页的结论——能省一轮来回。