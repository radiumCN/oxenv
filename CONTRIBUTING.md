# Contributing to OxEnv

Thank you for your interest in contributing to OxEnv!

## Development Workflow

1. Fork the repository and create a feature branch from `main`.
2. Make focused, minimal changes that follow existing crate boundaries.
3. Run verification checks before opening a pull request:

```bash
cargo fmt --all --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
```

If you changed `apps/desktop`:

```bash
cd apps/desktop
npm run typecheck
npm run build
```

## Crate Boundaries

- Keep all OS, process, network, config, and detection logic inside `crates/oxenv-core`.
- `crates/oxenv-cli` and `apps/desktop/src-tauri` should remain thin adapters over `oxenv-core`.
- Avoid adding GUI or platform-specific UI dependencies to `oxenv-core`.

## Commit Style

Use concise Conventional Commits where helpful (`feat:`, `fix:`, `docs:`, `chore:`, `refactor:`).

## Reporting Issues

Use the GitHub issue templates and include your OS, architecture, Rust version, and the output of `oxenv doctor --json` when relevant.
