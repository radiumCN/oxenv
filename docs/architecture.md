# OxEnv Architecture

OxEnv uses a **host-native orchestration** model implemented in Rust:

```text
┌────────────────────────┐   ┌────────────────────────┐
│   oxenv-cli (clap)     │   │  apps/desktop (Tauri2) │
│   Human & --json I/O   │   │  React + TS + Tailwind │
└───────────┬────────────┘   └───────────┬────────────┘
            │                            │
            └────────────┬───────────────┘
                         ▼
               ┌───────────────────┐
               │    oxenv-core     │
               │                   │
               │ - catalog         │
               │ - detector        │
               │ - process         │
               │ - port            │
               │ - project (.toml) │
               │ - state (.json)   │
               └───────────────────┘
```

## Key Design Decisions

1. **No Mandatory Containers**: Services run directly as native OS processes for fast startup, native filesystem I/O, and low memory overhead.
2. **Core Crate Isolation**: `oxenv-core` has zero dependency on Tauri or GUI libraries, so it builds cleanly on headless servers and powers CLI, desktop, and future MCP/daemon frontends.
3. **Explicit State Directory**: All runtime state, PID files, logs, and downloaded binaries live under `OXENV_HOME` (defaulting to the OS local data directory + `/oxenv`).
4. **Least-Privilege Future Helper**: Privileged actions (binding ports `80`/`443`, managing `/etc/hosts` or local DNS, trusting root CAs) are intentionally deferred to a separate, auditable helper binary rather than running the GUI as root/Administrator.
5. **Project-Scoped Configuration**: `.oxenv.toml` declares pinned runtime versions, required services, local domain, TLS flag, and environment variables per repository.
