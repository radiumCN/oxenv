# OxEnv

一个基于 **Rust** 构建的高性能、原生本地开发环境管理工具，灵感来源于 [FlyEnv](https://github.com/xpf0000/FlyEnv)。

[English](./README.md) · [简体中文](./README.zh-CN.md)

> **当前状态**：首个正式版本 **`v0.1.0`** 已发布（支持 **Windows `x86_64`、macOS `arm64` / `x86_64`、Linux `x86_64`**），前往 [GitHub Releases](https://github.com/radiumCN/oxenv/releases/tag/v0.1.0) 下载安装包。欢迎提 Issue、PR 与架构讨论。

## 为什么做 OxEnv？

相比依赖虚拟机/容器的 Docker 或体积较大的 Electron 桌面方案，OxEnv 采用更轻量的原生分层设计：

- **Rust 核心引擎（`oxenv-core`）**：统一封装服务目录、宿主机环境检测、进程生命周期管理、端口探测、日志查看与项目配置解析。
- **CLI 优先（`oxenv-cli`）**：轻量可脚本化命令行工具，支持 `--json` 输出，便于自动化与后续接入 AI/MCP。
- **轻量桌面端（`apps/desktop`）**：基于 **Tauri 2 + React + TypeScript + Tailwind CSS**，直接调用 `oxenv-core`，无需打包 Chromium 与 Node。
- **项目级隔离**：通过 `.oxenv.toml` 为每个项目声明所需的运行时版本、服务与本地域名。

## 目录结构

```text
oxenv/
├── crates/
│   ├── oxenv-core/        # Rust 核心引擎（服务目录、检测、进程、端口、反代、环境变量、更新检查）
│   ├── oxenv-cli/         # `oxenv` 命令行工具（支持 --json 与内置 MCP 服务）
│   └── oxenv-helper/      # 最小权限提权助手（`hosts-sync`、`cert-install-ca`）
├── apps/
│   └── desktop/           # Tauri 2 + React 19 + Vite + Tailwind CSS v4 桌面端
├── manifest/
│   └── packages.json      # 统一跨平台软件源清单（每日自动更新，附 SHA-256 校验）
├── scripts/
│   └── update-manifest.mjs
├── docs/
│   ├── architecture.md    # 架构设计与模块边界
│   └── roadmap.md         # v0.1 到 v1.0 路线图
└── .github/               # CI、跨平台 Release 与每日清单更新工作流
```

## 快速开始

### 环境要求

- Rust `1.85+`（edition `2024`）
- Node.js `20+` 与 `npm`（仅桌面前端需要）
- [Tauri 2 平台依赖](https://v2.tauri.app/start/prerequisites/)（仅打包/运行桌面端二进制时需要）

### 构建与使用 CLI

```bash
# 运行测试
cargo test --workspace

# 查看宿主机、已安装环境与端口归属
cargo run -p oxenv-cli -- doctor
cargo run -p oxenv-cli -- services
cargo run -p oxenv-cli -- ports

# 多版本运行时下载与管理（Node.js / Go 官方源）
cargo run -p oxenv-cli -- available node --lts --limit 5
cargo run -p oxenv-cli -- install node 22
cargo run -p oxenv-cli -- versions

# 目录级环境隔离与 Shell Hook
cargo run -p oxenv-cli -- project init ./my-app
cargo run -p oxenv-cli -- env --dir ./my-app
cargo run -p oxenv-cli -- exec --dir ./my-app -- node -v
cargo run -p oxenv-cli -- hook powershell

# 本地站点、反代配置（Caddy/Nginx）、TLS 与 hosts 预览
cargo run -p oxenv-cli -- site add api.test http://127.0.0.1:3000 --engine caddy
cargo run -p oxenv-cli -- site sync
cargo run -p oxenv-cli -- hosts preview

# 启动内置 MCP stdio 服务，供 AI 编程助手调用
cargo run -p oxenv-cli -- mcp
```

### 运行桌面端 UI

```bash
cd apps/desktop
npm install

# 浏览器预览（非 Tauri 环境自动切换预览数据）
npm run dev

# 启动原生 Tauri 2 桌面应用
npm run tauri dev
```

## 内置服务目录（24 项，含官方矢量 Logo）

| 分类 | 服务 |
| --- | --- |
| 运行时 | Node.js、Bun、Deno、Rust、Go、Python、PHP、Java、Ruby、Flutter |
| Web 服务器 | Nginx、Apache、Caddy、Tomcat、HTTP Server |
| 数据库 | PostgreSQL、MySQL、MariaDB、MongoDB |
| 缓存 | Redis、Memcached |
| 消息队列 | RabbitMQ |
| 工具 | Mailpit、mkcert |

**一键下载安装（统一清单 `manifest/packages.json`）**：`node`、`go`、`python`、`java`、`flutter`、`bun`、`deno`、`caddy`、`postgres`、`mailpit` 及 `redis`（Windows），全部经过 SHA-256 校验，并支持安装时自动写入用户 `PATH` / `*_HOME`。

## 路线图

完整计划见 [docs/roadmap.md](./docs/roadmap.md)，后续重点包括：

- 多版本二进制下载与 SHA256 校验管理
- 本地反向代理与自动 HTTPS（`mkcert`）
- 最小权限助手进程（用于 `80`/`443` 端口与本地域名/hosts 管理）
- Shell 集成（按目录自动切换 `PATH`）
- 内置 **MCP Server**，让 AI 编程助手可安全查询/控制本地环境

## 参与贡献

欢迎贡献代码与想法，请先阅读 [CONTRIBUTING.md](./CONTRIBUTING.md) 与 [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md)。

## 开源协议

采用双协议许可（任选其一）：

- [MIT License](./LICENSE-MIT)
- [Apache License, Version 2.0](./LICENSE-APACHE)
