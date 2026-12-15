# Darktide Forge

[简体中文](README.md) | **English**

A free, open-source mod manager for **Warhammer 40,000: Darktide**, built as a desktop app with Electron + Vue 3 + TypeScript. The UI is a spreadsheet-style grid instead of a card list: sort by column, multi-select with Ctrl/Shift, right-click for a cascading context menu.

![](images/banner.png)

## Download

Grab `Darktide-Forge-0.1.0-setup.exe` from [Releases](https://github.com/zl15935388145/darktide-forge/releases). The build is unsigned, so SmartScreen warns once.

## What it does

- **Installed mods** — scans `mods/`, reads `info.json` / `.mod`, shows version, author, file count and size in one table; enable/disable, rename, edit metadata inline.
- **Load order** — drag to reorder, automatic sorting, highlights problems (missing entries, unknown folders, `base` / `dmf` written into the order file) with a one-click fix.
- **Discover** — Nexus Mods chart / search browsing (1378 Darktide mods), four sort modes, paging, cover art, version lists.
- **Nexus account** — personal API key, quota display, "mods with updates" check. Free accounts work; no Premium required for anything this app does.
- **Translation center** — offline English→Chinese model (Transformers.js, downloaded on first use) as the default engine, Youdao Cloud as an optional second engine, on-disk cache.
- **Diagnostics** — 40+ checks (game folder, DML, mods folder, DMF, load order file, community rule table, disk space, logs, trash), each with an explanation and a fix button.
- **Themes / UI** — 6 colour themes, 4 wallpapers, 80–130% UI scale, Chinese and English interface, tray icon, optional auto-start.

![](images/en/01-installed.png)

## Load order

![](images/en/02-load-order.png)

## Diagnostics

![](images/en/03-diagnostics.png)

## Translation

![](images/en/04-translation.png)

## How mods get onto disk

Darktide Forge **does not download files itself**. It has no built-in downloader and ships no download engine:

- Clicking a download button opens the mod's file page in your default browser.
- `nxm://` links (from the Nexus "Mod manager download" button) are accepted and turned into a small pending list; installing from there also just opens the file page.
- After the archive is downloaded, drag it onto the window (or use **Install from file**) — `zip`, `7z`, `rar`, `tar`, `tar.gz` are supported and extracted with a bundled 7-Zip CLI.

This keeps the app small and keeps your Nexus session entirely in your own browser.

## Privacy

- Your Nexus API key, Youdao app key/secret and all settings live in `%APPDATA%\darktide-forge\settings.json` on your machine only.
- **No keys are compiled into the executable or shipped in the installer.** The source has only placeholder test values.
- No telemetry, no analytics, no remote logging. The only network calls are to `nexusmods.com` (with your key), `youdao.com` (if you enable it), and `hf-mirror.com` / Hugging Face when you download the offline translation model.
- Logs in `%APPDATA%\darktide-forge\logs\` are redacted: anything that looks like an API key, secret or token is masked before it is written.

## Requirements

- Windows 10 / 11 x64
- Warhammer 40,000: Darktide with DML (Darktide Mod Loader) installed
- Nexus account optional — everything except metadata and cover art works without one

## Build from source

```bash
# source lives on Gitee: https://gitee.com/zl1128/windows-tools (darktide-forge/)
npm ci
npm run typecheck     # tsc + vue-tsc
npm test              # 348 unit tests, node:test
npm run build         # electron-vite build -> out/
npm run dist          # NSIS installer -> release/
```

Notes:

- The build is unsigned, so Windows SmartScreen may warn on first run.
- `win.signAndEditExecutable: false` is set because electron-builder otherwise needs symlink privileges to unpack `winCodeSign`; the icon and version resources are injected by an `afterPack` hook (`scripts/afterPack.cjs`) using rcedit.
- The offline translation model (~114 MB) is **not** bundled — it is downloaded on demand into `%APPDATA%\darktide-forge\offline-model`.

## Architecture

```
src/
  core/       pure TypeScript logic (no Electron): scan, install, load order, rules, Nexus client, updates, translation
  main/       Electron main process: window, IPC, settings, logger, updater, 7-Zip bridge
  preload/    contextBridge API (contextIsolation on, nodeIntegration off)
  renderer/   Vue 3 UI (App.vue, i18n zh/en, themes)
  test/       node:test suites
vendor/7z/    7za.exe + license (LGPL), shipped as an extra resource
```

The IPC contract lives in `src/renderer/src/types.ts` (`ForgeApi`); `src/core` never imports Electron, which is what makes the 348 tests runnable with plain `node --test`.

## Third-party components

- Electron (MIT), Vue 3 (MIT), naive-ui (MIT), vue-i18n (MIT)
- Transformers.js + ONNX Runtime (Apache-2.0 / MIT) for offline translation
- 7-Zip `7za.exe` (LGPL-2.1) — separate executable under `resources/7z`, license file included
- Nexus Mods API v2, Youdao Cloud Translation API

## License

MIT. The bundled `7za.exe` remains under LGPL-2.1.

## Feedback

Use the Nexus Posts tab or open an issue here. Please include your Windows version, the app version from the title bar, and what the Diagnostics page says.