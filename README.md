# OxEnv

A fast, native, **Rust-powered** local development environment manager inspired by [FlyEnv](https://github.com/xpf0000/FlyEnv).

[English](./README.md) · [简体中文](./README.zh-CN.md)

> **Status**: `v0.1.0` released for **Windows (`x86_64`), macOS (`arm64` & `x86_64`), and Linux (`x86_64`)**. Download installers from [GitHub Releases](https://github.com/radiumCN/oxenv/releases/tag/v0.1.0). Contributions and feedback are warmly welcome.

## Why OxEnv?

Traditional local environment managers often rely on heavy containers (Docker/VMs) or large desktop shells (Electron). OxEnv explores a lighter approach:

- **Rust Core Engine (`oxenv-core`)**: Host-native process lifecycle management, runtime/version detection, port probing, log tailing, and project config parsing with zero container overhead.
- **CLI First-Class (`oxenv-cli`)**: Fast scriptable companion with `--json` output for automation and future AI/MCP integrations.
- **Lightweight Desktop Shell (`apps/desktop`)**: Built with **Tauri 2 + React + TypeScript + Tailwind CSS**, reusing `oxenv-core` directly instead of bundling Chromium/Node.
- **Directory-Scoped Isolation**: Pin runtimes, services, and local `.test` domains per repository via `.oxenv.toml`.

## Project Layout

```text
oxenv/
├── crates/
│   ├── oxenv-core/        # Shared Rust engine (catalog, detection, processes, ports, proxy, sysenv, updater)
│   ├── oxenv-cli/         # `oxenv` command-line tool (JSON output + stdio MCP server)
│   └── oxenv-helper/      # Least-privilege helper (`hosts-sync`, `cert-install-ca`)
├── apps/
│   └── desktop/           # Tauri 2 + React 19 + Vite + Tailwind CSS v4 desktop app
├── manifest/
│   └── packages.json      # Unified cross-platform manifest (auto-updated daily with SHA-256 digests)
├── scripts/
│   └── update-manifest.mjs
├── docs/
│   ├── architecture.md    # Design principles and crate boundaries
│   └── roadmap.md         # Milestones from v0.1 to v1.0
└── .github/               # CI, Release, and daily manifest update workflows
```

## Quick Start

### Prerequisites

- Rust `1.85+` (edition `2024`)
- Node.js `20+` and `npm` (only needed for the desktop UI)
- Platform prerequisites for [Tauri 2](https://v2.tauri.app/start/prerequisites/) (only needed when compiling the desktop binary)

### Build & Run the CLI

```bash
# Run tests
cargo test --workspace

# Inspect your local host, installed runtimes, and ports
cargo run -p oxenv-cli -- doctor
cargo run -p oxenv-cli -- services
cargo run -p oxenv-cli -- ports

# Manage remote runtime versions (Node.js / Go official releases)
cargo run -p oxenv-cli -- available node --lts --limit 5
cargo run -p oxenv-cli -- install node 22
cargo run -p oxenv-cli -- versions

# Directory-scoped environment & shell hook
cargo run -p oxenv-cli -- project init ./my-app
cargo run -p oxenv-cli -- env --dir ./my-app
cargo run -p oxenv-cli -- exec --dir ./my-app -- node -v
cargo run -p oxenv-cli -- hook powershell

# Local sites, reverse proxy configs (Caddy/Nginx), TLS & hosts preview
cargo run -p oxenv-cli -- site add api.test http://127.0.0.1:3000 --engine caddy
cargo run -p oxenv-cli -- site sync
cargo run -p oxenv-cli -- hosts preview

# Run built-in MCP stdio server for AI coding assistants
cargo run -p oxenv-cli -- mcp
```

### Run the Desktop UI

```bash
cd apps/desktop
npm install

# Preview UI in browser (automatically uses mock data outside Tauri)
npm run dev

# Launch native Tauri 2 desktop app
npm run tauri dev
```

## Supported Catalog (24 Built-in Services)

| Category | Entries |
| --- | --- |
| Runtimes | Node.js, Bun, Deno, Rust, Go, Python, PHP, Java, Ruby, Flutter |
| Web Servers | Nginx, Apache, Caddy, Tomcat, HTTP Server |
| Databases | PostgreSQL, MySQL, MariaDB, MongoDB |
| Cache | Redis, Memcached |
| Queues | RabbitMQ |
| Tools | Mailpit, mkcert |

**Cross-platform one-click installs (`manifest/packages.json`)**: `node`, `go`, `python`, `java`, `flutter`, `bun`, `deno`, `caddy`, `postgres`, `mailpit`, and `redis` (Windows), all verified with SHA-256 checksums and optional automatic `PATH` / `*_HOME` updates.

## Roadmap

See [docs/roadmap.md](./docs/roadmap.md) for the full plan, including:

- Versioned binary downloader & checksum verification
- Local reverse proxy & automatic HTTPS (`mkcert`)
- Privileged helper daemon for ports `80`/`443` and DNS/hosts management
- Shell integration (`cd` hook) for directory-aware `PATH` switching
- Built-in **MCP server** for AI coding assistants

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](./CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md).

## License

Dual-licensed under either of:

- [MIT License](./LICENSE-MIT)
- [Apache License, Version 2.0](./LICENSE-APACHE)

at your option.
