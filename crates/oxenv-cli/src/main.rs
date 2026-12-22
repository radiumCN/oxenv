use std::path::PathBuf;

use anyhow::Result;
use clap::{Parser, Subcommand};
use oxenv_core::{OxEnvEngine, ServiceStatus};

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
    /// Check listening status of common local development ports
    Ports,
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
    /// Show recent log lines for a managed service
    Logs {
        service: String,
        #[arg(short = 'n', long, default_value_t = 50)]
        lines: usize,
    },
    /// Manage isolated project workspaces (.oxenv.toml)
    Project {
        #[command(subcommand)]
        action: ProjectAction,
    },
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
                    "  Services    : {} installed, {} running",
                    summary.installed_count, summary.running_count
                );
                println!("  Projects    : {}", summary.project_count);
            }
        }
        Commands::Services => {
            let services = engine.list_services()?;
            if cli.json {
                println!("{}", serde_json::to_string_pretty(&services)?);
            } else {
                println!(
                    "{:<12} {:<12} {:<14} {:<8} VERSION",
                    "ID", "CATEGORY", "STATUS", "PORT"
                );
                println!("{}", "-".repeat(78));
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
                    let version = svc.version.unwrap_or_else(|| "-".into());
                    println!(
                        "{:<12} {:<12} {:<14} {:<8} {}",
                        svc.id,
                        svc.category.as_str(),
                        status,
                        port,
                        version
                    );
                }
            }
        }
        Commands::Ports => {
            let ports = engine.list_ports();
            if cli.json {
                println!("{}", serde_json::to_string_pretty(&ports)?);
            } else {
                println!("{:<8} {:<12} {:<14} STATUS", "PORT", "ID", "SERVICE");
                println!("{}", "-".repeat(48));
                for p in ports {
                    let state = if p.listening { "listening" } else { "free" };
                    println!(
                        "{:<8} {:<12} {:<14} {}",
                        p.port,
                        p.service_id.unwrap_or_else(|| "-".into()),
                        p.service_name.unwrap_or_else(|| "-".into()),
                        state
                    );
                }
            }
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
        Commands::Logs { service, lines } => {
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
    }

    Ok(())
}
