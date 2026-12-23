# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.11] - 2026-12-23

### Fixed
- **Scope install progress banner to the active service**: fixed `Service Workspace → Versions` rendering another service's active `InstallProgressBanner` (e.g. showing Rust extraction progress while viewing Node.js); buttons now show a tooltip explaining which service is currently installing.
- **Keep install progress visible until UI state finishes refreshing**: deferred `InstallPhase::Done` in `install_version_with_options` until after user `PATH`/env updates complete, kept `InstallProgressBanner` visible (showing 100% emerald bar on `done`) until `refreshAll()` completes before displaying the success toast, and immediately reflected installed versions from local state in release lists.
- **Filter prerelease versions from stable upgrade prompts**: added `isPrereleaseVersion` so stable installs (e.g. Node.js `26.15.1`) are no longer prompted to upgrade to `-alpha`/`-beta`/`-rc` builds, and labeled prerelease entries as `Prerelease` / `预发布`.
- **Friendly PostgreSQL initialization guidance**: starting an uninitialized managed PostgreSQL instance now replaces the raw CLI `--cmd override` error with localized guidance and an inline **Initialize & Start** card (plus a shortcut to the **Databases** tab to set custom credentials first).

### Changed
- **Unified badge & tag system**: introduced a reusable `<Badge>` primitive (`Badges.tsx`) with theme-aware semantic tones (`success`, `soft`, `accent`, `neutral`, `warning`, `muted`) and migrated all tags across `StatusBadge`, `OriginBadge`, `ServiceWorkspaceTab`, `VersionsTab`, `OverviewTab`, `SitesTab`, `SettingsTab`, `Titlebar`, `ConfigEditor`, and `RedisBrowserPanel`.

## [0.1.10] - 2026-12-23

### Fixed
- **Prevent tray context menu flicker on left click**: set `.show_menu_on_left_click(false)` on `TrayIconBuilder` so left-clicking the system tray icon directly restores and focuses the main window without briefly flashing the right-click menu.

## [0.1.9] - 2026-12-22

### Fixed
- **Reopen hidden window from macOS Dock**: handled `tauri::RunEvent::Reopen` and called `unminimize()` + `show()` + `set_focus()` on both Dock reopen and tray click events so clicking the Dock icon restores OxEnv after closing to the menu bar tray.
- **Native macOS window controls**: added `apps/desktop/src-tauri/tauri.macos.conf.json` (`decorations: true`, `titleBarStyle: "Overlay"`, `hiddenTitle: true`) so macOS builds render native top-left traffic lights while Windows/Linux remain frameless, and updated `Titlebar.tsx` to hide right-aligned Windows buttons and reserve left spacing on macOS.

## [0.1.8] - 2026-12-22

### Fixed
- **Live streaming progress for macOS Homebrew install/upgrade**: `brew_install_or_upgrade` now streams `stdout`/`stderr` line-by-line into `oxenv://install-progress` (`message` field) and transitions phases (`Downloading` → `Extracting` → `Activating`) as Homebrew runs.
- **Sliding indeterminate progress bar**: replaced the static pulsing `w-1/3` bar in `InstallProgressBanner` with a smooth horizontal sweep animation (`oxenv-indeterminate`, respecting `prefers-reduced-motion`) and displays the latest live `progress.message` line underneath.
- **Prevent vertical wrapping on managed version row badges & buttons**: truncated long `bin_dir` paths (`max-w-* truncate` with hover `title`) and added `shrink-0 whitespace-nowrap` to `Default` / `Set Default` / `In PATH` / `Add PATH` / `Uninstall` / `Confirm` / `Cancel` controls in both `Service Workspace` and `Toolbox → Packages`.

## [0.1.7] - 2026-12-22

### Added
- **macOS Homebrew fallback for services without prebuilt macOS manifest assets**: `Service Workspace → Versions` now detects Homebrew formula status (`brew info --json=v2`) for `nginx`, `apache` (`httpd`), `redis`, `php`, `mariadb`, `memcached`, `rabbitmq`, and `tomcat`, offering one-click **Install / Upgrade via Homebrew** with live progress feedback.

### Fixed
- **Safe internal symlink & hardlink extraction in `.tar.gz` archives**: replaced the blanket rejection of tar link entries with a two-pass extractor that allows relative symlinks and hardlinks whose resolved targets (including chained links) stay strictly inside the extraction root, fixing Python, Ruby, and PostgreSQL installs/upgrades on macOS/Linux while still rejecting absolute paths, `..` traversal, and symlink-chain escapes.
- **Upgrade & install progress banner in Service Workspace**: extracted a shared `InstallProgressBanner` component (showing phase, MB downloaded/total, percentage, or pulse indicator for verifying/extracting/activating/unknown sizes) and displayed it in `Service Workspace` alongside optimistic instant feedback when starting installs or upgrades.
- **Service detection now prefers the OxEnv-managed default version**: `detect_all` now resolves `OXENV_HOME/apps/<service>/<default_version>` via `find_managed_binary` before falling back to system `PATH`/Homebrew, so upgraded runtimes immediately reflect the new version in `Service` and the header badge even when macOS GUI apps do not inherit `~/.zshrc`.
- **macOS Java stub detection & version badge layout**: `probe_version` now ignores non-zero exit codes so `/usr/bin/java` errors are never shown as version strings, falls back to keg-only Homebrew OpenJDK and `/Library/Java/JavaVirtualMachines` on macOS, prevents `External`/`Current`/`Open Folder` badges and buttons from wrapping vertically, filters `list_supported_release_services` by `current_platform()`, and adds an empty-state guard for `releases.length === 0`.
- **Clean Adoptium Java version strings**: `scripts/update-manifest.mjs` and `manifest/packages.json` now prefer `openjdk_version` (e.g. `21.0.13.1`, `17.0.21.1`) instead of Adoptium's encoded `semver` field (`+100000002`).

## [0.1.6] - 2026-12-22

### Fixed
- **Reliable in-app update downloads under GitHub API rate limits**: when `api.github.com` returns HTTP 403 or fails and `check_for_update` falls back to `releases.atom`, OxEnv now resolves the matching platform desktop installer (including its real `sha256` digest and `Content-Length` size) from `releases/expanded_assets/<tag>` so **Download & Install** remains available with SHA-256 verification instead of dropping back to the browser release link.

## [0.1.5] - 2026-12-22

### Fixed
- **Surface detected external/system versions in Version Management & Packages**: added `extractSemver` / version comparison helpers (`apps/desktop/src/lib/version.ts`) handling formats like `go version go1.26.12 windows/amd64`, `rustc`, `openjdk`, `nginx`, and `Redis`; `Service Workspace → Versions` now displays active external/system installations (version, `External` + `Current` badges, path, and `Open Folder`), marks matching releases as `Current (External)` with an optional `Install Managed` action, and highlights newer releases relative to the detected external version without modifying or deleting existing files. `Toolbox → Packages` now also shows the currently installed version, origin, and path for the selected service.

## [0.1.4] - 2026-12-22

### Added
- **MySQL / MariaDB / PostgreSQL init & full-screen IDE manager**: initialize isolated instances with custom credentials (temporary `--init-file` / `--pwfile`, removed immediately, passwords passed only via `MYSQL_PWD` / `PGPASSWORD`); full-height TablePlus-style split workbench with DB `<Select />` switcher, borderless table browser, instant `SELECT 100` preview, `Schema` / `COUNT(*)` quick actions, resizable SQL editor, query history, result filtering, cell full-value JSON modal inspector, CSV copy/export, create/drop database (system DB guard + 3s reset), password change, **Remember Password** with silent auto-reconnect, and anti-double-click busy states.
- **Native pure-Rust Redis data browser**: zero external CLI dependency (`RESP2` over TCP), non-blocking `SCAN` with quick pattern chips, `DB 0–15` custom `<Select />` auto-refresh, structured views for `hash`/`zset`/`list`/`set`, JSON pretty-print toggle for `string`, TTL editing, key create/delete, raw command console, Remember Password & silent auto-reconnect.
- **Floating Toast notifications & quick data shortcuts**: non-blocking bottom-right Toasts (auto-dismiss success, dismissible error) with zero layout shift, plus quick **DBs / Browse →** buttons on running services in `Overview` and `Service Workspace`.

### Fixed
- **Pure-Flex IDE height & global design token consistency**: replaced hardcoded `calc(100vh-146px)` with pure Flex height chains, wrapped `.oxenv-input` inside `@layer components` so icon padding utilities (`pl-7`/`pr-8`) never collide with text, migrated legacy cards/buttons across 9 views to `.oxenv-card` / `--ox-*` theme tokens, and removed hardcoded `min-w-[120px]` from `Select` that caused dropdown overlap in compact connection bars.

## [0.1.3] - 2026-12-22

### Added
- **In-app update download & launcher**: `Settings → About` now matches the current platform's desktop installer (`_x64-setup.exe`, `.dmg`, `.AppImage`), streams it to Downloads with a live progress bar, verifies SHA-256 when provided, launches the installer directly, and shows release notes plus a quick **Show in Folder** button.
- **Branded Windows NSIS installer**: added custom 24-bit `nsis-sidebar.bmp` and `nsis-header.bmp` artwork, `SimpChinese` + `English` language selector, `currentUser` install mode, `lzma` compression, and `OxEnv` Start Menu folder.
- **Light / Dark / System theme & UI redesign**: adopted a Linear/Arc inset rounded canvas with a unified neutral shell, clean Vercel/Linear true-neutral monochrome palette (paired Dark & Light themes with zero blue/lavender cast), de-boxed quiet sidebar icons, adaptive high-contrast colors for all 24 service icons in both themes, persistent Service Workspace hero header with underline tabs, streamlined titlebar running-status pill, reusable `<Switch />` component, CJK font stack, GB memory progress bar, enriched `About` card, and calmer `.oxenv-btn-quiet` table actions.

### Fixed
- **Light-mode contrast & visual polish**: softened `Installed` badge styling across themes, fixed white-on-light hover text on bottom sidebar navigation items, removed duplicate service logo/title inside the workspace `Service` card, and made `Bun`, `Deno`, `HTTP Server`, `Tomcat`, and all other icons crisp on light backgrounds.

## [0.1.2] - 2026-12-22

### Changed
- **Redesigned transparent OxEnv brand logo & multi-resolution icons**: replaced the boxy dark-background ring icon with a crisp transparent orange-to-rust rounded squircle featuring a symmetric hexagon container and `>_` mark; regenerated `32x32.png`, `128x128.png`, `128x128@2x.png`, `icon.png` (512px), 7-size Windows `icon.ico` (`16`–`256px`), and 4-size Retina macOS `icon.icns` (`ic07`–`ic10`); updated titlebar logo and favicon to `oxenv-logo.svg`.
- **Clearer release artifact naming**: renamed CLI release archives from `oxenv-*` to `oxenv-cli-*` (`oxenv-cli-windows-x86_64.zip`, `oxenv-cli-macos-*.tar.gz`, `oxenv-cli-linux-x86_64.tar.gz`) to distinguish them cleanly from desktop installers.

## [0.1.1] - 2026-12-22

### Added
- **FlyEnv-style desktop workspace & redesign**: grouped module sidebar with inline daemon toggle switches, per-service workspace (`Service | Versions | Config File | Logs`), deduplicated `Toolbox` (`Sites | Projects | Ports | Packages`), Settings module visibility grid (`General | Modules | Environment | Backup | About`), global titlebar quick actions, unified custom dark `Select` with service icons, and smooth GPU-accelerated page/panel/dropdown transitions.
- **Built-in config editor & DB templates**: allowlisted config editing (`nginx`, `caddy`, `redis`, `mysql`, `mariadb`, `mongodb`) with line numbers, `Tab` indentation, `Ctrl/Cmd+S` save, reload, and reset; launch templates for `mysql`, `mariadb`, `mongodb`, and `rabbitmq`, plus Postgres `Init DB` action.
- **Unified manifest expanded to 18 services / 55 verified SHA-256 entries**: added `rust` (standalone `[pkg.rust]` 6-platform bundles merged into standard sysroot layout), `mysql` (`9.7.4` / `8.4.13` / `8.0.46` with incremental MD5→SHA-256 verification cache), `mkcert` (`v1.4.4`, 6 platforms with SHA-256), `nginx`, `php`, `ruby`, and `mariadb`; expanded `flutter` & `mariaDB` multi-platform assets; added cache-bypass `Refresh` button in Versions UI.
- **One-click upgrade with database safety guard**: detects newer available releases with optional cleanup of older managed versions while always preserving `OXENV_HOME/data/` and `config/` and blocking auto-removal across stateful database major-version jumps.
- **Desktop features & engineering**: modularized `App.tsx` into components & tabs, `tauri-plugin-autostart` launch-at-login toggle, portable JSON config backup/restore, localized tray actions, port search & inline kill, and service search filter.

### Fixed
- **Sites & `mkcert` reliability**: `oxenv-core`, `oxenv-helper`, and desktop `install_local_ca_elevated` now resolve OxEnv-managed `mkcert` before falling back to system `PATH`; added localized missing-`mkcert` banner with one-click **Install mkcert & Trust CA** action.
- **Responsiveness & polish**: converted blocking Tauri commands to async `spawn_blocking`, propagated real env-write errors, fixed macOS `~/.zshrc` detection, shortened manifest cache TTL from 6h to 15m, prevented unsupported service refresh errors, removed duplicate sidebar headers/workspace titles, fixed sidebar row click targets, and disabled accidental UI text selection outside inputs/logs/mono values.

## [0.1.0] - 2026-12-22

### Added
- **Cross-platform foundation**: Rust workspace (`oxenv-core`, `oxenv-cli`, `oxenv-helper`) + Tauri 2 / React 19 / TypeScript / Tailwind CSS desktop app (`apps/desktop`) targeting **Windows, macOS (Apple Silicon & Intel), and Linux**.
- **24 built-in services with official vector SVG logos** (`simple-icons`, offline bundled): Node.js, Bun, Deno, Rust, Go, Python, PHP, Java, Ruby, Flutter, Nginx, Apache, Caddy, Tomcat, HTTP Server, PostgreSQL, MySQL, MariaDB, MongoDB, Redis, Memcached, RabbitMQ, Mailpit, and mkcert.
- **Unified multi-platform package manifest** (`manifest/packages.json` + `scripts/update-manifest.mjs` + daily GitHub Actions cron): **11 cross-platform services / 36 release entries** with verified SHA-256 digests (`node`, `go`, `python`, `java`, `flutter`, `bun`, `deno`, `caddy`, `postgres`, `redis`, `mailpit`), covering `windows-x86_64/aarch64`, `darwin-aarch64/x86_64`, and `linux-x86_64/aarch64` via rate-limit-free feeds and GitHub `expanded_assets` digests.
- **Safe installation, version switching & uninstall**: streaming HTTPS downloads with mandatory SHA-256 verification, zip/tar.gz traversal guard, auto-write of user `PATH` / `*_HOME` / `GOROOT` env vars (`oxenv-core::sysenv`), inline-confirmed uninstall on both `Services` and `Versions` tabs (plus system uninstaller / folder reveal for external installs).
- **Local HTTPS sites & elevated helper integration**: `oxenv-core::proxy` (`Caddyfile` & Nginx generators, `mkcert` issuance), scoped `# BEGIN OXENV MANAGED` hosts manager, and least-privilege `oxenv-helper` (`hosts-sync`, `cert-install-ca`) wired into the desktop `Sites` tab via Windows UAC (`RunAs`), macOS `osascript` admin prompt, and Linux `pkexec`.
- **macOS support**: Homebrew/Cargo fallback binary discovery (`/opt/homebrew/bin`, `/usr/local/bin`, `~/.cargo/bin`) for Finder-launched `.app` bundles, `icon.icns` bundle icon, `aarch64-apple-darwin` & `x86_64-apple-darwin` targets in `.github/workflows/release.yml` for CLI, helper, and desktop installers.
- **Desktop UX & utilities**: custom frameless dark titlebar with crisp outer border, F1-F12 / browser reload blocking, minimize-to-tray, real-time log streaming (`oxenv://log-lines`), one-click batch enable/start/stop, full EN/zh-CN i18n, update checker (`oxenv update-check` + `Settings` UI), and built-in stdio MCP server (`oxenv mcp`).
- **Open-source scaffolding**: dual `MIT OR Apache-2.0` license, CI & Release workflows, issue/PR templates, architecture & roadmap docs.
