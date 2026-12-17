# Darktide Forge

English | [简体中文](README.zh-CN.md)

A free, open-source mod manager for **Warhammer 40,000: Darktide**, built as a desktop app with Electron + Vue 3 + TypeScript. The UI is a spreadsheet-style grid instead of a card list: sort by column, multi-select with Ctrl/Shift, right-click for a cascading context menu.

> **Unofficial tool.** Darktide Forge is a community project, not affiliated with, endorsed by, or supported by Fatshark, Games Workshop, or Nexus Mods. *Warhammer 40,000: Darktide* and all related names and marks belong to their respective owners. Mod names, descriptions and cover art shown in the app belong to the mods' own authors and are displayed only inside your own machine.

## Screenshots

*These are shot on a demo profile — twelve made-up mods with placeholder artwork — so nothing in this repository is a third-party mod asset. The UI itself is fully translated to English; the screenshots show the Chinese build because that is the author's daily one.*

**Installed mods.** Everything in `mods/` in one grid: per-row state flags, current vs. latest version, author, load-order position, size, and a details panel with cover, description and file counts.

![Installed mods](screenshots/01-installed.jpg)

**Load order.** Drag a row to move it, Ctrl/Shift to move a block, or use the row's `⋯` menu to send one mod straight to the top or bottom. Mods that sit on disk but not in the order file are listed on the right with a one-click "add to order".

![Load order](screenshots/02-load-order.jpg)

**Diagnostics.** 40+ checks on the game folder, loader, framework, order file and disk. Every item says what is wrong, why it matters, and — where it can be fixed automatically — carries a button that does it.

![Diagnostics](screenshots/03-diagnostics.jpg)

**Translation centre.** An English→Chinese model runs on your own CPU: no key, no quota, nothing leaves the machine. Youdao Cloud is available as a second engine if you prefer it. Translated text is cached on disk so the same paragraph is never translated twice.

![Translation centre](screenshots/04-translation.jpg)

## What it does

- **Installed mods** — scans `mods/`, reads `info.json` / `.mod`, shows version, author, file count and size in one table; enable/disable, rename, edit metadata inline.
- **Load order** — drag to reorder, automatic sorting, highlights problems (missing entries, unknown folders, `base` / `dmf` written into the order file) with a one-click fix.
- **Discover** — Nexus Mods chart / search browsing (1378 Darktide mods), four sort modes, paging, cover art, version lists.
- **Nexus account** — personal API key, quota display, "mods with updates" check. Free accounts work; no Premium required for anything this app does.
- **Translation center** — offline English→Chinese model (Transformers.js, downloaded on first use) as the default engine, Youdao Cloud as an optional second engine, on-disk cache.
- **Diagnostics** — 40+ checks (game folder, DML, mods folder, DMF, load order file, community rule table, disk space, logs, trash), each with an explanation and a fix button.
- **Themes / UI** — 6 colour themes, 4 wallpapers, 80–130% UI scale, Chinese and English interface, tray icon, optional auto-start.

## How mods get onto disk

Darktide Forge **does not download files itself**. It has no built-in downloader and ships no download engine:

- Clicking a download button opens the mod's file page in your default browser.
- `nxm://` links (from the Nexus "Mod manager download" button) are accepted and turned into a small pending list; installing from there also just opens the file page.
- After the archive is downloaded, drag it onto the window (or use **Install from file**) — `zip`, `7z`, `rar`, `tar`, `tar.gz` are supported and extracted with a bundled 7-Zip CLI.
- **Mod folders work too.** Drop a single mod folder, a whole `mods/` folder, or a Bilibili-style "mod pack" root — the app walks it (up to three levels) and lists every folder that contains a `.mod` or `info.json`.

This keeps the app small and keeps your Nexus session entirely in your own browser.

## Privacy

- Your Nexus API key, Youdao app key/secret and all settings live in `%APPDATA%\darktide-forge\settings.json` on your machine only.
- **No keys are compiled into the executable or shipped in the installer.** The source has only placeholder test values.
- No telemetry, no analytics, no remote logging. The only network calls are to `nexusmods.com` (with your key), `youdao.com` (if you enable it), and `hf-mirror.com` / Hugging Face when you download the offline translation model.
- Logs in `%APPDATA%\darktide-forge\logs\` are redacted: anything that looks like an API key, secret or token is masked before it is written.

## Requirements

- Windows 10 / 11 x64
- Node.js 20 or newer (build only)
- Warhammer 40,000: Darktide with DML (Darktide Mod Loader) installed

## Build from source

```bash
git clone https://github.com/zl15935388145/darktide-forge.git
cd darktide-forge
npm install
npm run typecheck     # tsc + vue-tsc
npm test              # 364 unit tests, node:test
npm run build         # electron-vite build -> out/
npm run dist          # NSIS installer -> release/
```

`npm run dev` starts the app with HMR. The installer is produced by `electron-builder` (`electron-builder.yml`, `win.target: nsis`, x64, unsigned). Output: `release/Darktide-Forge-0.3.0-setup.exe`.

Notes:

- The build is unsigned, so Windows SmartScreen may warn on first run. Source and build steps are provided here for review.
- `scripts/afterPack.cjs` flips Electron fuses on the packaged exe: ASAR integrity validation and "only load from app.asar" on, `ELECTRON_RUN_AS_NODE` / `NODE_OPTIONS` / `--inspect` off, cookies encrypted on disk. Edit or repack `resources/app.asar` and the app refuses to start (`Integrity check failed for asar archive`). This is tamper detection, not obfuscation — the JavaScript is still readable after extracting the asar.
- Upgrading from a build made before the fuses landed logs you out of Nexus once: existing cookies were written unencrypted and are not picked up by the encrypted store.
- `win.signAndEditExecutable: false` is set because electron-builder otherwise needs symlink privileges to unpack `winCodeSign`; drop that line if you have an admin shell and a code-signing certificate.
- The offline translation model (~114 MB) is **not** bundled — it is downloaded on demand into `%APPDATA%\darktide-forge\offline-model`.

## Project layout

```
src/
  core/       pure TypeScript logic (no Electron): scan, install, load order, rules, Nexus client, updates, translation
  main/       Electron main process: window, IPC, settings, logger, updater, 7-Zip bridge
  preload/    contextBridge API (contextIsolation on, nodeIntegration off)
  renderer/   Vue 3 UI (App.vue, i18n zh/en, themes)
  test/       node:test suites
build/        icon sources (icon.ico / icon.png) and the PowerShell script that generates them
scripts/      afterPack.cjs — Electron fuses, run automatically after packaging
vendor/7z/    7za.exe + license (LGPL), shipped as an extra resource
```

Release assets (Nexus BBCode, promo images) and the development log are kept in a local work area and are **not** part of this repository — see `.gitignore` for the exact list and the reasons. The four images under `screenshots/` are shot on a demo profile made for this repository; the older screenshot set, which showed third-party mod covers, is not published.

## Third-party components and data sources

Libraries shipped inside the installer:

- Electron (MIT), Vue 3 (MIT), naive-ui (MIT), vue-i18n (MIT), fflate (MIT), electron-updater (MIT)
- Transformers.js (Apache-2.0) + ONNX Runtime (MIT) — offline translation runtime
- 7-Zip `7za.exe` (LGPL-2.1) — separate executable under `resources/7z`, license file included

Obtained at runtime, never redistributed by this project:

- **Offline translation model** — Helsinki-NLP opus-mt EN→ZH (CC-BY 4.0), downloaded into `%APPDATA%\darktide-forge\offline-model` on first use
- **Nexus Mods API v2 / Youdao Cloud Translation API** — called with your own key; mod metadata and covers stay cached on your machine and are not part of any release
- **Darktide Mod Loader / Darktide Mod Framework** — runtime dependencies you install yourself; no DML/DMF code or patched bundle data is bundled

Community data used inside the app:

- **Load-order rules** — *not bundled.* The rules table (which mods are obsolete, which cannot be installed together, what must load before what) is the work of the Servo-Modquisitor author (xsSplater, Nexus #139) and is distributed there under GPL-3.0. Because this project is MIT and does not want to redistribute someone else's dataset, the app ships with an empty rules table: you fetch that JSON yourself and import it from the Diagnostics page (or drop it on the window). Only the factual fields are read; the check logic and all wording are this project's own.
- **Mod database** (`mod_database.json`) — also not bundled. If you want Chinese names/authors pre-filled, you import that JSON yourself from the Settings page.

Both imports are optional. Without them the app still works: it checks the dependencies each mod declares inside its own `.mod` file, and everything else behaves the same.

## License

MIT — see [LICENSE](LICENSE). The bundled `7za.exe` remains under LGPL-2.1. Game names, trademarks and mod assets remain the property of their respective owners; the MIT license covers this project's own source and assets only.

---

## 中文说明

Darktide Forge 是一个《战锤 40K：暗潮》模组管理器（Electron + Vue 3 + TypeScript），界面是电子表格形态：列排序、Ctrl/Shift 多选、右键级联菜单。

**核心功能**：已安装列表（版本、作者、大小、启停、行内编辑）、加载顺序（拖拽/自动排序/问题修复）、发现页（N 网榜单与搜索）、账号与配额、翻译中心（默认离线模型，可切有道）、诊断页（40+ 项检查，每项带修法）、六套主题。

**下载方式**：程序不内置下载器。点下载按钮会用系统浏览器打开 N 网文件页；下完把压缩包拖进窗口即可安装（zip / 7z / rar / tar）。

**隐私**：N 网 API Key、有道密钥和全部设置只存在 `%APPDATA%\darktide-forge\settings.json`，不会被编译进 exe，安装包里也不含任何密钥；日志写入前会打码，无遥测。

**从源码构建**：`npm install` → `npm run typecheck` → `npm test` → `npm run build` → `npm run dist`（产物在 `release/`）。

更细的开发记录见 `docs/开发日志.md`。