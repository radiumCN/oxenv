use std::path::PathBuf;

use anyhow::{Context, Result};
use clap::{Parser, Subcommand};
use oxenv_core::{
    InstallPhase, OxEnvEngine, ProcessOrigin, ProxyEngine, ServiceStatus, ShellKind, exec_in_env,
    render_hook_script, render_shell_script, run_mcp_stdio, sample_remote_manifest,
};

#[derive(Debug, Parser)]
#[command(
    name = "oxenv",
    version,
    about = "Fast, native, Rust-powered local development environment manager"
)]
struct Cli {
    /// Emit machine-readable JSON output where supported
    #[arg(long, global = true)]
    json: bool,

    #[command(subcommand)]
    command: Commands,
}

#[derive(Debug, Subcommand)]
enum Commands {
    /// Show host overview, OxEnv paths, and detected runtime summary
    Doctor,
    /// List all supported runtimes, web servers, databases, and tools
    Services,
    /// Check listening status and owning processes for default daemon ports
    Ports,
    /// List locally installed runtime/service versions under OXENV_HOME/apps
    Versions {
        /// Optional service id filter (e.g. node, go, caddy)
        service: Option<String>,
    },
    /// Set the global default version for a service installed under OXENV_HOME/apps
    Use { service: String, version: String },
    /// List installable remote releases for the current platform
    Available {
        /// Optional service filter (currently built-in: node, go)
        service: Option<String>,
        #[arg(long)]
        lts: bool,
        #[arg(long, default_value_t = 12)]
        limit: usize,
        #[arg(long)]
        no_cache: bool,
    },
    /// Download, verify SHA-256, and install a runtime version under OXENV_HOME/apps
    Install {
        service: String,
        version: String,
        #[arg(long)]
        no_cache: bool,
        /// Do not automatically add installed bin/ directory or home env var to user environment
        #[arg(long)]
        no_env: bool,
    },
    /// Remove a locally installed version under OXENV_HOME/apps
    Uninstall { service: String, version: String },
    /// Manage cached manifests and temporary download files
    Cache {
        #[command(subcommand)]
        action: CacheAction,
    },
    /// Resolve .oxenv.toml and default versions for a directory
    Env {
        #[arg(long, default_value = ".")]
        dir: PathBuf,
        /// Emit shell activation script (powershell, bash, zsh, fish)
        #[arg(long)]
        shell: Option<String>,
    },
    /// Execute a command with directory-scoped runtimes and .env variables injected
    Exec {
        #[arg(long, default_value = ".")]
        dir: PathBuf,
        #[arg(required = true, trailing_var_arg = true, allow_hyphen_values = true)]
        command: Vec<String>,
    },
    /// Print a shell hook snippet for automatic directory switching
    Hook {
        /// Target shell (powershell, bash, zsh, fish)
        shell: String,
    },
    /// Start a managed background service (uses PATH binary or --cmd override)
    Start {
        service: String,
        #[arg(long)]
        cmd: Option<String>,
        #[arg(last = true)]
        args: Vec<String>,
    },
    /// Stop a managed background service started by OxEnv
    Stop { service: String },
    /// Restart a managed background service
    Restart { service: String },
    /// Mark a daemon service as enabled for one-click startup
    Enable { service: String },
    /// Remove a daemon service from one-click startup
    Disable { service: String },
    /// Start all enabled daemons (or all installed stopped daemons if none are marked)
    StartAll,
    /// Stop all OxEnv-managed running daemons
    StopAll,
    /// Show recent log lines for a managed service (or clear them with --clear)
    Logs {
        service: String,
        #[arg(short = 'n', long, default_value_t = 50)]
        lines: usize,
        #[arg(long)]
        clear: bool,
    },
    /// Start project services and sync proxy mapping declared in .oxenv.toml
    Up {
        #[arg(long, default_value = ".")]
        dir: PathBuf,
    },
    /// Stop OxEnv-managed services declared in .oxenv.toml
    Down {
        #[arg(long, default_value = ".")]
        dir: PathBuf,
    },
    /// View or update OxEnv settings (e.g. mirror manifest URL)
    Config {
        #[command(subcommand)]
        action: ConfigAction,
    },
    /// Manage persistent user-level environment variables and PATH entries
    SysEnv {
        #[command(subcommand)]
        action: SysEnvAction,
    },
    /// Initialize an isolated database data directory under OXENV_HOME/data
    InitDb {
        /// Database service id (currently supported: postgres)
        service: String,
        #[arg(long, default_value = "default")]
        instance: String,
    },
    /// Inspect or generate custom mirror manifest JSON templates
    Manifest {
        #[command(subcommand)]
        action: ManifestAction,
    },
    /// Manage isolated project workspaces (.oxenv.toml)
    Project {
        #[command(subcommand)]
        action: ProjectAction,
    },
    /// Manage local virtual host sites and reverse proxy configs (Caddy/Nginx)
    Site {
        #[command(subcommand)]
        action: SiteAction,
    },
    /// Preview or sync the managed OxEnv block in the system hosts file
    Hosts {
        #[command(subcommand)]
        action: HostsAction,
    },
    /// Run OxEnv as a stdio Model Context Protocol (MCP) server for AI assistants
    Mcp,
    /// Check GitHub Releases for a newer OxEnv version
    UpdateCheck,
}

#[derive(Debug, Subcommand)]
enum SiteAction {
    /// List configured local sites
    List,
    /// Add or update a local reverse proxy site
    Add {
        domain: String,
        upstream: String,
        #[arg(long, default_value = "caddy")]
        engine: String,
        #[arg(long)]
        no_tls: bool,
    },
    /// Remove a site by domain or id
    Remove { id_or_domain: String },
    /// Enable a site
    Enable { id_or_domain: String },
    /// Disable a site
    Disable { id_or_domain: String },
    /// Issue a trusted local TLS certificate using mkcert
    Cert { id_or_domain: String },
    /// Generate Caddyfile and Nginx virtual host configs under OXENV_HOME/config
    Sync,
}

#[derive(Debug, Subcommand)]
enum HostsAction {
    /// Preview the merged hosts file content without modifying the system file
    Preview,
    /// Write the managed OxEnv block to the system hosts file
    Sync,
}

#[derive(Debug, Subcommand)]
enum ManifestAction {
    /// Print a sample JSON manifest for hosting self-managed or mirror packages
    Sample,
}

#[derive(Debug, Subcommand)]
enum SysEnvAction {
    /// List OxEnv-managed user env vars and PATH entries
    List,
    /// Write a persistent user-level environment variable
    Set { key: String, value: String },
    /// Remove a persistent user-level environment variable
    Remove { key: String },
    /// Prepend a directory to the user-level PATH
    AddPath { dir: PathBuf },
    /// Remove a directory from the user-level PATH
    RemovePath { dir: PathBuf },
}

#[derive(Debug, Subcommand)]
enum ConfigAction {
    /// Show current OxEnv configuration
    Get,
    /// Set or clear custom/mirror manifest JSON URL
    SetManifestUrl { url: Option<String> },
}

#[derive(Debug, Subcommand)]
enum CacheAction {
    /// Remove cached manifests and download archives
    Clean,
}

#[derive(Debug, Subcommand)]
enum ProjectAction {
    /// Create .oxenv.toml and register the directory in OxEnv
    Init {
        #[arg(default_value = ".")]
        path: PathBuf,
        #[arg(long)]
        name: Option<String>,
    },
    /// List registered projects
    List,
    /// Unregister a project by id or name (does not delete project files)
    Remove { id_or_name: String },
}

fn origin_label(origin: ProcessOrigin) -> &'static str {
    match origin {
        ProcessOrigin::Managed => "managed",
        ProcessOrigin::External => "external",
        ProcessOrigin::None => "-",
    }
}

fn main() -> Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::from_default_env())
        .with_target(false)
        .init();

    let cli = Cli::parse();
    let engine = OxEnvEngine::open()?;

    match cli.command {
        Commands::Doctor => {
            let summary = engine.host_summary()?;
            if cli.json {
                println!("{}", serde_json::to_string_pretty(&summary)?);
            } else {
                println!("OxEnv Doctor");
                println!("  OS          : {} ({})", summary.os, summary.arch);
                if let Some(host) = summary.hostname {
                    println!("  Hostname    : {host}");
                }
                println!(
                    "  Memory      : {} / {} MB",
                    summary.used_memory_mb, summary.total_memory_mb
                );
                println!("  CPUs        : {}", summary.cpu_count);
                println!("  OXENV_HOME  : {}", summary.oxenv_home);
                println!(
                    "  Services    : {} installed, {} running ({} managed)",
                    summary.installed_count, summary.running_count, summary.managed_running_count
                );
                println!("  Versions    : {} local", summary.installed_version_count);
                println!("  Projects    : {}", summary.project_count);
            }
        }
        Commands::Services => {
            let services = engine.list_services()?;
            if cli.json {
                println!("{}", serde_json::to_string_pretty(&services)?);
            } else {
                println!(
                    "{:<12} {:<11} {:<10} {:<10} {:<7} {:<8} VERSION",
                    "ID", "CATEGORY", "STATUS", "ORIGIN", "PORT", "PID"
                );
                println!("{}", "-".repeat(92));
                for svc in services {
                    let status = match svc.status {
                        ServiceStatus::Running => "running",
                        ServiceStatus::Stopped => "stopped",
                        ServiceStatus::Installed => "installed",
                        ServiceStatus::NotInstalled => "missing",
                    };
                    let port = svc
                        .port
                        .map(|p| p.to_string())
                        .unwrap_or_else(|| "-".into());
                    let pid = svc
                        .owner_pid
                        .map(|p| p.to_string())
                        .unwrap_or_else(|| "-".into());
                    let version = svc
                        .default_version
                        .or(svc.version)
                        .unwrap_or_else(|| "-".into());
                    println!(
                        "{:<12} {:<11} {:<10} {:<10} {:<7} {:<8} {}",
                        svc.id,
                        svc.category.as_str(),
                        status,
                        origin_label(svc.origin),
                        port,
                        pid,
                        version
                    );
                }
            }
        }
        Commands::Ports => {
            let ports = engine.list_ports()?;
            if cli.json {
                println!("{}", serde_json::to_string_pretty(&ports)?);
            } else {
                println!(
                    "{:<7} {:<12} {:<11} {:<10} {:<8} PROCESS",
                    "PORT", "ID", "STATUS", "ORIGIN", "PID"
                );
                println!("{}", "-".repeat(72));
                for p in ports {
                    let state = if p.listening { "listening" } else { "free" };
                    let pid = p.pid.map(|v| v.to_string()).unwrap_or_else(|| "-".into());
                    let proc_name = p.process_name.unwrap_or_else(|| "-".into());
                    println!(
                        "{:<7} {:<12} {:<11} {:<10} {:<8} {}",
                        p.port,
                        p.service_id.unwrap_or_else(|| "-".into()),
                        state,
                        origin_label(p.origin),
                        pid,
                        proc_name
                    );
                }
            }
        }
        Commands::Versions { service } => {
            let versions = engine.list_versions(service.as_deref())?;
            if cli.json {
                println!("{}", serde_json::to_string_pretty(&versions)?);
            } else if versions.is_empty() {
                println!("No local versions found under OXENV_HOME/apps.");
            } else {
                println!(
                    "{:<12} {:<14} {:<9} BIN DIR",
                    "SERVICE", "VERSION", "DEFAULT"
                );
                println!("{}", "-".repeat(72));
                for v in versions {
                    let default_mark = if v.is_default { "*" } else { "-" };
                    println!(
                        "{:<12} {:<14} {:<9} {}",
                        v.service_id,
                        v.version,
                        default_mark,
                        v.bin_dir.display()
                    );
                }
            }
        }
        Commands::Use { service, version } => {
            let active = engine.use_version(&service, &version)?;
            if cli.json {
                println!("{}", serde_json::to_string_pretty(&active)?);
            } else {
                println!(
                    "Set default {} version to {} ({})",
                    active.service_id,
                    active.version,
                    active.bin_dir.display()
                );
            }
        }
        Commands::Available {
            service,
            lts,
            limit,
            no_cache,
        } => {
            let releases =
                engine.list_available_releases(service.as_deref(), lts, limit, !no_cache)?;
            if cli.json {
                println!("{}", serde_json::to_string_pretty(&releases)?);
            } else if releases.is_empty() {
                println!("No matching releases found for current platform.");
            } else {
                println!(
                    "{:<10} {:<14} {:<6} {:<11} RELEASED",
                    "SERVICE", "VERSION", "LTS", "INSTALLED"
                );
                println!("{}", "-".repeat(60));
                for r in releases {
                    println!(
                        "{:<10} {:<14} {:<6} {:<11} {}",
                        r.service_id,
                        r.version,
                        if r.lts { "yes" } else { "-" },
                        if r.installed { "yes" } else { "-" },
                        r.released_at.unwrap_or_else(|| "-".into())
                    );
                }
            }
        }
        Commands::Install {
            service,
            version,
            no_cache,
            no_env,
        } => {
            let json_mode = cli.json;
            let mut last_phase: Option<InstallPhase> = None;
            let installed = engine.install_version_with_options(
                &service,
                &version,
                !no_cache,
                !no_env,
                |progress| {
                    if json_mode {
                        return;
                    }
                    match progress.phase {
                        InstallPhase::Downloading => {
                            let mb = progress.downloaded_bytes as f64 / (1024.0 * 1024.0);
                            if let Some(total) = progress.total_bytes {
                                let total_mb = total as f64 / (1024.0 * 1024.0);
                                eprint!(
                                    "\rDownloading {service} {version}: {mb:.1} / {total_mb:.1} MB"
                                );
                            } else {
                                eprint!("\rDownloading {service} {version}: {mb:.1} MB");
                            }
                        }
                        phase if last_phase != Some(phase) => {
                            if last_phase == Some(InstallPhase::Downloading) {
                                eprintln!();
                            }
                            let label = match phase {
                                InstallPhase::Verifying => "Verifying SHA-256...",
                                InstallPhase::Extracting => "Extracting archive safely...",
                                InstallPhase::Activating => "Activating...",
                                InstallPhase::Done => "Done.",
                                InstallPhase::Downloading => "",
                            };
                            if !label.is_empty() {
                                eprintln!("{label}");
                            }
                        }
                        _ => {}
                    }
                    last_phase = Some(progress.phase);
                },
            )?;
            if cli.json {
                println!("{}", serde_json::to_string_pretty(&installed)?);
            } else {
                println!(
                    "Installed {} {} -> {}{}",
                    installed.service_id,
                    installed.version,
                    installed.bin_dir.display(),
                    if installed.is_default {
                        " (set as default)"
                    } else {
                        ""
                    }
                );
            }
        }
        Commands::Uninstall { service, version } => {
            let removed = engine.uninstall_version(&service, &version)?;
            if cli.json {
                println!(
                    "{}",
                    serde_json::json!({ "service": service, "version": version, "removed": removed })
                );
            } else {
                println!("Uninstalled {service} {version} ({})", removed.display());
            }
        }
        Commands::Cache { action } => match action {
            CacheAction::Clean => {
                let freed = engine.clean_cache()?;
                if cli.json {
                    println!("{}", serde_json::json!({ "freed_bytes": freed }));
                } else {
                    let mb = freed as f64 / (1024.0 * 1024.0);
                    println!("Cleaned cache (freed {mb:.2} MB).");
                }
            }
        },
        Commands::Env { dir, shell } => {
            let abs_dir = if dir.is_absolute() {
                dir
            } else {
                std::env::current_dir()?.join(dir)
            };
            let resolved = engine.resolve_env(&abs_dir)?;
            if let Some(shell_name) = shell {
                let kind = ShellKind::parse(&shell_name)?;
                let script = render_shell_script(&resolved, kind);
                if !script.is_empty() {
                    println!("{script}");
                }
            } else if cli.json {
                println!("{}", serde_json::to_string_pretty(&resolved)?);
            } else {
                match (&resolved.project_name, &resolved.config_path) {
                    (Some(name), Some(path)) => {
                        println!("Project  : {name} ({})", path.display());
                    }
                    _ => println!("Project  : (none found in current or parent directories)"),
                }
                if !resolved.resolved_runtimes.is_empty() {
                    println!("Runtimes :");
                    for r in &resolved.resolved_runtimes {
                        println!(
                            "  - {} {} (requested {}, source: {}) -> {}",
                            r.service_id,
                            r.resolved_version,
                            r.requested,
                            r.source,
                            r.bin_dir.display()
                        );
                    }
                }
                if !resolved.missing_runtimes.is_empty() {
                    println!("Missing  :");
                    for (id, ver) in &resolved.missing_runtimes {
                        println!("  - {id} {ver} (not found under OXENV_HOME/apps)");
                    }
                }
                if !resolved.env_vars.is_empty() {
                    println!("Env Vars : {} keys", resolved.env_vars.len());
                }
            }
        }
        Commands::Exec { dir, command } => {
            let (program, args) = command
                .split_first()
                .context("missing command after `oxenv exec`")?;
            let abs_dir = if dir.is_absolute() {
                dir
            } else {
                std::env::current_dir()?.join(dir)
            };
            let resolved = engine.resolve_env(&abs_dir)?;
            let status = exec_in_env(&resolved, program, args)?;
            if !status.success() {
                std::process::exit(status.code().unwrap_or(1));
            }
        }
        Commands::Hook { shell } => {
            let kind = ShellKind::parse(&shell)?;
            println!("{}", render_hook_script(kind));
        }
        Commands::Start { service, cmd, args } => {
            let record = engine.start_service(&service, cmd, args)?;
            if cli.json {
                println!("{}", serde_json::to_string_pretty(&record)?);
            } else {
                println!(
                    "Started '{}' (pid {}) -> logs: {}",
                    record.service_id,
                    record.pid,
                    record.log_path.display()
                );
            }
        }
        Commands::Stop { service } => {
            let pid = engine.stop_service(&service)?;
            if cli.json {
                println!(
                    "{}",
                    serde_json::json!({ "service": service, "stopped_pid": pid })
                );
            } else {
                println!("Stopped '{service}' (pid {pid})");
            }
        }
        Commands::Restart { service } => {
            let record = engine.restart_service(&service)?;
            if cli.json {
                println!("{}", serde_json::to_string_pretty(&record)?);
            } else {
                println!(
                    "Restarted '{}' (pid {}) -> logs: {}",
                    record.service_id,
                    record.pid,
                    record.log_path.display()
                );
            }
        }
        Commands::Enable { service } => {
            let list = engine.set_service_enabled(&service, true)?;
            if cli.json {
                println!("{}", serde_json::json!({ "enabled_services": list }));
            } else {
                println!("Enabled '{service}' for one-click startup.");
            }
        }
        Commands::Disable { service } => {
            let list = engine.set_service_enabled(&service, false)?;
            if cli.json {
                println!("{}", serde_json::json!({ "enabled_services": list }));
            } else {
                println!("Disabled '{service}' from one-click startup.");
            }
        }
        Commands::StartAll => {
            let rep = engine.start_enabled_services()?;
            if cli.json {
                println!("{}", serde_json::to_string_pretty(&rep)?);
            } else {
                println!(
                    "Started : {}",
                    if rep.affected.is_empty() {
                        "-".into()
                    } else {
                        rep.affected.join(", ")
                    }
                );
                if !rep.skipped.is_empty() {
                    println!("Skipped : {}", rep.skipped.join(", "));
                }
            }
        }
        Commands::StopAll => {
            let rep = engine.stop_all_managed()?;
            if cli.json {
                println!("{}", serde_json::to_string_pretty(&rep)?);
            } else {
                println!(
                    "Stopped : {}",
                    if rep.affected.is_empty() {
                        "-".into()
                    } else {
                        rep.affected.join(", ")
                    }
                );
                if !rep.skipped.is_empty() {
                    println!("Skipped : {}", rep.skipped.join(", "));
                }
            }
        }
        Commands::Logs {
            service,
            lines,
            clear,
        } => {
            if clear {
                engine.clear_logs(&service)?;
                if cli.json {
                    println!(
                        "{}",
                        serde_json::json!({ "service": service, "cleared": true })
                    );
                } else {
                    println!("Cleared logs for '{service}'.");
                }
            } else {
                let entries = engine.service_logs(&service, lines)?;
                if cli.json {
                    println!("{}", serde_json::to_string_pretty(&entries)?);
                } else if entries.is_empty() {
                    println!("No logs found for '{service}'.");
                } else {
                    for line in entries {
                        println!("{line}");
                    }
                }
            }
        }
        Commands::Up { dir } => {
            let abs_dir = if dir.is_absolute() {
                dir
            } else {
                std::env::current_dir()?.join(dir)
            };
            let report = engine.project_up(&abs_dir)?;
            if cli.json {
                println!("{}", serde_json::to_string_pretty(&report)?);
            } else {
                println!(
                    "Project '{}' up ({})",
                    report.project_name,
                    report.config_path.display()
                );
                if !report.started_services.is_empty() {
                    println!("  Started : {}", report.started_services.join(", "));
                }
                if !report.already_running.is_empty() {
                    println!("  Running : {}", report.already_running.join(", "));
                }
                if !report.skipped_services.is_empty() {
                    println!("  Skipped : {}", report.skipped_services.join(", "));
                }
                if let Some(site) = report.registered_site {
                    println!("  Site    : {site} (proxy synced)");
                }
            }
        }
        Commands::Down { dir } => {
            let abs_dir = if dir.is_absolute() {
                dir
            } else {
                std::env::current_dir()?.join(dir)
            };
            let report = engine.project_down(&abs_dir)?;
            if cli.json {
                println!("{}", serde_json::to_string_pretty(&report)?);
            } else {
                println!(
                    "Project '{}' down ({})",
                    report.project_name,
                    report.config_path.display()
                );
                if !report.stopped_services.is_empty() {
                    println!("  Stopped : {}", report.stopped_services.join(", "));
                }
                if !report.skipped_services.is_empty() {
                    println!("  Skipped : {}", report.skipped_services.join(", "));
                }
            }
        }
        Commands::Config { action } => match action {
            ConfigAction::Get => {
                let settings = engine.get_settings()?;
                if cli.json {
                    println!("{}", serde_json::to_string_pretty(&settings)?);
                } else {
                    println!("OXENV_HOME   : {}", settings.oxenv_home);
                    println!(
                        "Manifest URL : {}",
                        settings
                            .manifest_url
                            .unwrap_or_else(|| "(official default)".into())
                    );
                }
            }
            ConfigAction::SetManifestUrl { url } => {
                let settings = engine.set_manifest_url(url)?;
                if cli.json {
                    println!("{}", serde_json::to_string_pretty(&settings)?);
                } else {
                    println!(
                        "Updated Manifest URL -> {}",
                        settings
                            .manifest_url
                            .unwrap_or_else(|| "(official default)".into())
                    );
                }
            }
        },
        Commands::InitDb { service, instance } => {
            let data_dir = engine.init_database(&service, &instance)?;
            if cli.json {
                println!(
                    "{}",
                    serde_json::json!({ "service": service, "instance": instance, "data_dir": data_dir })
                );
            } else {
                println!(
                    "Initialized {service} data directory at {}",
                    data_dir.display()
                );
            }
        }
        Commands::Manifest { action } => match action {
            ManifestAction::Sample => {
                println!(
                    "{}",
                    serde_json::to_string_pretty(&sample_remote_manifest())?
                );
            }
        },
        Commands::SysEnv { action } => match action {
            SysEnvAction::List => {
                let snap = engine.get_user_env()?;
                if cli.json {
                    println!("{}", serde_json::to_string_pretty(&snap)?);
                } else {
                    println!("Managed Env Vars:");
                    if snap.vars.is_empty() {
                        println!("  (none)");
                    } else {
                        for (k, v) in snap.vars {
                            println!("  {k} = {v}");
                        }
                    }
                    println!("Managed PATH Entries:");
                    if snap.managed_paths.is_empty() {
                        println!("  (none)");
                    } else {
                        for p in snap.managed_paths {
                            println!("  {}", p.display());
                        }
                    }
                }
            }
            SysEnvAction::Set { key, value } => {
                let snap = engine.set_user_env_var(&key, &value)?;
                if cli.json {
                    println!("{}", serde_json::to_string_pretty(&snap)?);
                } else {
                    println!("Set user env var '{key}' (restart terminal to pick up changes).");
                }
            }
            SysEnvAction::Remove { key } => {
                let snap = engine.remove_user_env_var(&key)?;
                if cli.json {
                    println!("{}", serde_json::to_string_pretty(&snap)?);
                } else {
                    println!("Removed user env var '{key}'.");
                }
            }
            SysEnvAction::AddPath { dir } => {
                let snap = engine.add_user_path(&dir)?;
                if cli.json {
                    println!("{}", serde_json::to_string_pretty(&snap)?);
                } else {
                    println!(
                        "Added '{}' to user PATH (restart terminal to pick up changes).",
                        dir.display()
                    );
                }
            }
            SysEnvAction::RemovePath { dir } => {
                let snap = engine.remove_user_path(&dir)?;
                if cli.json {
                    println!("{}", serde_json::to_string_pretty(&snap)?);
                } else {
                    println!("Removed '{}' from user PATH.", dir.display());
                }
            }
        },
        Commands::Project { action } => match action {
            ProjectAction::Init { path, name } => {
                let (record, cfg_path) = engine.init_project(&path, name)?;
                if cli.json {
                    println!(
                        "{}",
                        serde_json::json!({ "project": record, "config_path": cfg_path })
                    );
                } else {
                    println!("Initialized project '{}'", record.name);
                    println!("  Config : {}", cfg_path.display());
                    if let Some(domain) = record.domain {
                        println!("  Domain : {domain} (tls: {})", record.tls);
                    }
                }
            }
            ProjectAction::List => {
                let projects = engine.list_projects()?;
                if cli.json {
                    println!("{}", serde_json::to_string_pretty(&projects)?);
                } else if projects.is_empty() {
                    println!(
                        "No projects registered. Run `oxenv project init` in a project directory."
                    );
                } else {
                    for p in projects {
                        println!(
                            "{} | {} | {}",
                            p.name,
                            p.domain.unwrap_or_else(|| "-".into()),
                            p.path.display()
                        );
                    }
                }
            }
            ProjectAction::Remove { id_or_name } => {
                let removed = engine.remove_project(&id_or_name)?;
                if cli.json {
                    println!("{}", serde_json::to_string_pretty(&removed)?);
                } else {
                    println!(
                        "Removed project '{}' ({})",
                        removed.name,
                        removed.path.display()
                    );
                }
            }
        },
        Commands::Site { action } => match action {
            SiteAction::List => {
                let sites = engine.list_sites()?;
                if cli.json {
                    println!("{}", serde_json::to_string_pretty(&sites)?);
                } else if sites.is_empty() {
                    println!("No sites configured. Run `oxenv site add <domain> <upstream>`.");
                } else {
                    println!(
                        "{:<24} {:<8} {:<6} {:<8} UPSTREAM",
                        "DOMAIN", "ENGINE", "TLS", "ENABLED"
                    );
                    println!("{}", "-".repeat(76));
                    for s in sites {
                        let eng = match s.engine {
                            ProxyEngine::Caddy => "caddy",
                            ProxyEngine::Nginx => "nginx",
                        };
                        println!(
                            "{:<24} {:<8} {:<6} {:<8} {}",
                            s.domain,
                            eng,
                            if s.tls { "yes" } else { "no" },
                            if s.enabled { "yes" } else { "no" },
                            s.upstream
                        );
                    }
                }
            }
            SiteAction::Add {
                domain,
                upstream,
                engine: proxy_engine,
                no_tls,
            } => {
                let eng = ProxyEngine::parse(&proxy_engine)?;
                let site = engine.add_site(domain, upstream, eng, !no_tls)?;
                if cli.json {
                    println!("{}", serde_json::to_string_pretty(&site)?);
                } else {
                    println!(
                        "Configured site {} -> {} ({:?}, tls: {})",
                        site.domain, site.upstream, site.engine, site.tls
                    );
                }
            }
            SiteAction::Remove { id_or_domain } => {
                let removed = engine.remove_site(&id_or_domain)?;
                if cli.json {
                    println!("{}", serde_json::to_string_pretty(&removed)?);
                } else {
                    println!("Removed site '{}'", removed.domain);
                }
            }
            SiteAction::Enable { id_or_domain } => {
                let site = engine.toggle_site(&id_or_domain, true)?;
                if cli.json {
                    println!("{}", serde_json::to_string_pretty(&site)?);
                } else {
                    println!("Enabled site '{}'", site.domain);
                }
            }
            SiteAction::Disable { id_or_domain } => {
                let site = engine.toggle_site(&id_or_domain, false)?;
                if cli.json {
                    println!("{}", serde_json::to_string_pretty(&site)?);
                } else {
                    println!("Disabled site '{}'", site.domain);
                }
            }
            SiteAction::Cert { id_or_domain } => {
                let site = engine.issue_site_cert(&id_or_domain)?;
                if cli.json {
                    println!("{}", serde_json::to_string_pretty(&site)?);
                } else {
                    println!(
                        "Issued certificate for {} -> {}",
                        site.domain,
                        site.cert_path
                            .as_ref()
                            .map(|p| p.display().to_string())
                            .unwrap_or_default()
                    );
                }
            }
            SiteAction::Sync => {
                let result = engine.sync_proxy_configs()?;
                if cli.json {
                    println!("{}", serde_json::to_string_pretty(&result)?);
                } else {
                    println!("Synced reverse proxy configs:");
                    println!(
                        "  Caddy ({} sites) : {}",
                        result.caddy_site_count,
                        result.caddyfile_path.display()
                    );
                    println!(
                        "  Nginx ({} sites) : {}",
                        result.nginx_site_count,
                        result.nginx_conf_path.display()
                    );
                }
            }
        },
        Commands::Hosts { action } => match action {
            HostsAction::Preview => {
                let preview = engine.preview_hosts()?;
                if cli.json {
                    println!("{}", serde_json::json!({ "content": preview }));
                } else {
                    print!("{preview}");
                }
            }
            HostsAction::Sync => {
                let path = engine.sync_hosts()?;
                if cli.json {
                    println!("{}", serde_json::json!({ "path": path, "synced": true }));
                } else {
                    println!("Synced managed OxEnv block into {}", path.display());
                }
            }
        },
        Commands::Mcp => {
            let stdin = std::io::stdin();
            let stdout = std::io::stdout();
            run_mcp_stdio(&engine, stdin.lock(), stdout.lock())?;
        }
        Commands::UpdateCheck => {
            let info = oxenv_core::check_for_update()?;
            if cli.json {
                println!("{}", serde_json::to_string_pretty(&info)?);
            } else if !info.has_published_release {
                println!(
                    "OxEnv v{} — no GitHub Release published yet ({})",
                    info.current_version, info.release_url
                );
            } else if info.update_available {
                println!(
                    "Update available: v{} -> v{} ({})",
                    info.current_version,
                    info.latest_version.unwrap_or_default(),
                    info.release_url
                );
            } else {
                println!("OxEnv v{} is up to date.", info.current_version);
            }
        }
    }

    Ok(())
}
