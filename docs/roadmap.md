# OxEnv Roadmap

## v0.1 — Foundation (Current)
- [x] Cargo workspace (`oxenv-core`, `oxenv-cli`)
- [x] Built-in catalog & host binary/version detection
- [x] Managed background process start/stop/log tailing
- [x] Default daemon TCP port status inspection
- [x] `.oxenv.toml` project config initialization & registry
- [x] Tauri 2 + React + Tailwind desktop shell scaffold

## v0.2 — Package & Version Manager
- [x] Side-by-side multi-version storage under `OXENV_HOME/apps` (`versions` / `use`)
- [x] Ancestor `.oxenv.toml` lookup, `oxenv env` / `oxenv exec` / `oxenv hook`
- [x] SHA-256 verification & traversal-guarded archive extraction (`.zip` / `.tar.gz`)
- [x] Port-to-PID ownership detection and `managed` / `external` process distinction
- [x] Graceful stop with PID reuse protection, readiness probe, and `restart`
- [x] Remote manifest fetching (Node.js & Go official releases + custom `OXENV_MANIFEST_URL`) with TTL cache
- [x] Streaming downloads with SHA-256 verification, atomic install/uninstall, and Tauri progress events
- [ ] Built-in upstream manifests for Rust, Python, PHP, Nginx, Caddy, PostgreSQL, Redis

## v0.3 — Sites, Reverse Proxy & Local HTTPS
- [x] Caddy & Nginx reverse proxy configuration generators (`oxenv site sync`)
- [x] Strict domain/upstream validation preventing config & hosts injection
- [x] `mkcert` integration for trusted local TLS certificates (`oxenv site cert`)
- [x] Scoped `# BEGIN OXENV MANAGED` hosts block manager (`oxenv hosts preview/sync`)
- [x] Desktop UI `Sites` tab with config & hosts preview
- [ ] Scoped privileged helper (`oxenv-helper`) for ports `80`/`443` and elevated hosts writes

## v0.4 — Developer Experience & AI
- [x] Built-in `oxenv mcp` stdio server (Model Context Protocol) for AI coding assistants
- [x] Cross-platform CLI release workflow via GitHub Actions (`.github/workflows/release.yml`)
- [x] System tray quick-restore menu in desktop app
- [x] Real-time log streaming over Tauri events (`oxenv://log-lines`)
- [x] Built-in upstream manifests for Node.js, Go, Caddy, and Mailpit
- [ ] Cross-platform desktop installers (Windows MSI/NSIS, macOS DMG, Linux AppImage/deb)
