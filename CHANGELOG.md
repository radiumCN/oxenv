# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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
