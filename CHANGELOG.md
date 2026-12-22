# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Ancestor `.oxenv.toml` discovery and optional `[proxy]` routing schema.
- Local side-by-side version scanner and matcher (`oxenv versions`, `oxenv use`).
- Directory-scoped environment resolver, command runner, and shell hooks (`oxenv env`, `oxenv exec`, `oxenv hook`).
- Pure-Rust SHA-256 verification and traversal-guarded `.zip`/`.tar.gz` extraction in `oxenv-core::archive`.
- Port-to-PID ownership inspection (`netstat` on Windows, `lsof` on Unix) and `managed` vs `external` process origin tracking.
- Graceful stop with executable-name PID reuse guard, startup readiness probe, and `oxenv restart`.
- Remote release manifest fetchers (Node.js official index + `SHASUMS256.txt`, Go official JSON API, and custom `OXENV_MANIFEST_URL`) with local TTL caching.
- Streaming HTTPS downloader with mandatory SHA-256 verification, single-root flattening, atomic install/uninstall, and cache cleanup (`oxenv available`, `oxenv install`, `oxenv uninstall`, `oxenv cache clean`).
- Desktop UI `Versions` tab upgraded with remote release browser, `Install` / `Uninstall` actions, and live `oxenv://install-progress` bar.
- Local reverse proxy & site registry (`oxenv-core::proxy`): domain/upstream injection validation, `Caddyfile` and Nginx `oxenv.conf` generators, and `mkcert` certificate issuance.
- Scoped managed `hosts` block manager (`oxenv-core::hosts`) with `# BEGIN OXENV MANAGED` / `# END OXENV MANAGED` markers, idempotent merging, CRLF/LF preservation, and least-privilege `PermissionDenied` handling.
- CLI `oxenv site {list,add,remove,enable,disable,cert,sync}` and `oxenv hosts {preview,sync}` commands.
- Desktop UI `Sites` tab with add/enable/remove site controls, `mkcert` certificate button, and live `Caddyfile` + managed `hosts` preview.
- Built-in stdio Model Context Protocol (MCP) server (`oxenv mcp`) exposing 10 safe tools for AI coding assistants (`oxenv_doctor`, `oxenv_list_services`, `oxenv_list_ports`, `oxenv_list_versions`, `oxenv_list_sites`, `oxenv_resolve_env`, `oxenv_service_logs`, `oxenv_start_service`, `oxenv_stop_service`, `oxenv_restart_service`).
- Cross-platform CLI release workflow (`.github/workflows/release.yml`) building Linux, macOS (arm64), and Windows release archives with SHA-256 checksums.
- Built-in GitHub Releases manifest support for **Caddy** (`caddyserver/caddy`) and **Mailpit** (`axllent/mailpit`) with SHA-256 digest / companion checksum verification.
- Desktop system tray (`Open OxEnv` / `Quit` / left-click restore) via Tauri `tray-icon`.
- Real-time log streaming over Tauri events (`oxenv://log-lines`) with a `Live stream` toggle in the `Logs` tab.
- Daemon default launch templates (`oxenv-core::template`) for Caddy, Nginx, Redis, Mailpit, and PostgreSQL, preferring OxEnv-installed default versions under `OXENV_HOME/apps`.
- Project orchestration commands (`oxenv up` / `oxenv down`) and persisted mirror manifest configuration (`oxenv config get` / `set-manifest-url`), plus `oxenv logs --clear`.
- Built-in `mkcert` raw single-binary installer support (`archive_type = "raw"`).
- Least-privilege `oxenv-helper` crate exposing allowlisted `hosts-sync` and `cert-install-ca` actions.
- Cross-platform desktop installer job (`build-desktop` via `tauri-apps/tauri-action`) in `.github/workflows/release.yml`.
- Desktop UI `Settings` tab (mirror URL, cache cleanup), EN/中文 language switcher, `mkcert` release button, project `Up`/`Down`/`Remove`, `Clear Logs`, and tray `Sync Proxy Configs` action.
- Built-in **Bun** (`oven-sh/bun`) and **Deno** (`denoland/deno`) official GitHub Releases manifests (bringing built-in upstream sources to 7: Node.js, Go, Bun, Deno, Caddy, Mailpit, mkcert).
- Optional `GITHUB_TOKEN` / `GH_TOKEN` env var forwarding for GitHub API requests with actionable `403`/`429` rate-limit errors.
- `oxenv init-db postgres` helper for initializing isolated UTF-8 PostgreSQL clusters under `OXENV_HOME/data/postgres/`.
- `oxenv manifest sample` command to emit a ready-to-edit custom mirror manifest JSON template.
- Expanded built-in service catalog to 24 entries including Apache, Tomcat, HTTP Server, Bun, Flutter, Java, Node.js, PHP, Python, Ruby, Rust, MariaDB, MongoDB, MySQL, PostgreSQL, Redis, RabbitMQ, Memcached, Go, Deno, Nginx, Caddy, Mailpit, and mkcert, with a new `queue` category.
- One-click service enable/disable & batch startup/shutdown (`oxenv enable`/`disable`/`start-all`/`stop-all`, plus desktop `一键启用` / `停止全部托管` toolbar and per-card enable toggle).
- Persistent user-level environment variables & PATH management (`oxenv-core::sysenv`, `oxenv sys-env {list,set,remove,add-path,remove-path}`): uses Windows `[Environment]::SetEnvironmentVariable(..., 'User')` (zero 1024-char truncation) and Unix `# BEGIN OXENV ENV` rc blocks; exposed in desktop `Settings` and one-click `Add to PATH` in `Versions`.
- Unified repository package manifest architecture (`manifest/packages.json`, `scripts/update-manifest.mjs`, `.github/workflows/update-manifest.yml`): daily scheduled updates with verified SHA-256 checksums for Node.js, Go, Java (Eclipse Adoptium), Flutter, Bun, Deno, Caddy, Mailpit, and Redis (Windows), dynamically rendered in the desktop `Versions` tab.
- Desktop UI `Versions` tab, active workspace banner, managed/external badges, and port PID column.

## [0.1.0] - 2026-12-22

### Added
- Initial Rust workspace with `oxenv-core` and `oxenv-cli`.
- Built-in catalog and host detection for common runtimes, web servers, databases, caches, and dev tools.
- Managed background process start/stop/log tailing with PID tracking and stale PID pruning.
- Loopback TCP port inspection for default daemon ports.
- Project workspace config (`.oxenv.toml`) initialization and registry commands.
- Tauri 2 + React + TypeScript + Tailwind CSS desktop shell in `apps/desktop`.
- Open-source repository scaffolding (dual MIT/Apache-2.0 license, CI workflow, docs, templates).
