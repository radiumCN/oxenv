# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-22

### Added
- Initial Rust workspace with `oxenv-core` and `oxenv-cli`.
- Built-in catalog and host detection for common runtimes, web servers, databases, caches, and dev tools.
- Managed background process start/stop/log tailing with PID tracking and stale PID pruning.
- Loopback TCP port inspection for default daemon ports.
- Project workspace config (`.oxenv.toml`) initialization and registry commands.
- Tauri 2 + React + TypeScript + Tailwind CSS desktop shell in `apps/desktop`.
- Open-source repository scaffolding (dual MIT/Apache-2.0 license, CI workflow, docs, templates).
