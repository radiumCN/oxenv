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
