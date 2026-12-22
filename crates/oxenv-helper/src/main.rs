use std::process::Command;

use anyhow::{Context, Result, bail};
use clap::{Parser, Subcommand};
use oxenv_core::{normalize_domain, sync_system_hosts};

/// Strictly allowlisted helper binary for privileged OxEnv operations.
///
/// Only accepts structured, validated actions — never arbitrary shell commands.
#[derive(Debug, Parser)]
#[command(name = "oxenv-helper", version)]
struct HelperCli {
    #[command(subcommand)]
    command: HelperCommand,
}

#[derive(Debug, Subcommand)]
enum HelperCommand {
    /// Update only the `# BEGIN OXENV MANAGED` block in the system hosts file
    HostsSync {
        /// Comma-separated list of validated hostnames (empty clears managed block)
        #[arg(long, default_value = "")]
        domains: String,
    },
    /// Install the local mkcert root CA into the OS trust store
    CertInstallCa,
}

fn main() -> Result<()> {
    let cli = HelperCli::parse();
    match cli.command {
        HelperCommand::HostsSync { domains } => {
            let mut validated = Vec::new();
            for raw in domains.split(',') {
                let trimmed = raw.trim();
                if trimmed.is_empty() {
                    continue;
                }
                validated.push(normalize_domain(trimmed)?);
            }
            let path = sync_system_hosts(&validated)?;
            println!(
                "{}",
                serde_json::json!({
                    "action": "hosts-sync",
                    "path": path,
                    "domains": validated,
                    "ok": true
                })
            );
        }
        HelperCommand::CertInstallCa => {
            let mkcert = which_mkcert().context("mkcert binary not found on PATH")?;
            let status = Command::new(mkcert)
                .arg("-install")
                .status()
                .context("failed to execute mkcert -install")?;
            if !status.success() {
                bail!("mkcert -install exited with status {status}");
            }
            println!(
                "{}",
                serde_json::json!({
                    "action": "cert-install-ca",
                    "ok": true
                })
            );
        }
    }
    Ok(())
}

fn which_mkcert() -> Option<String> {
    if let Ok(paths) = oxenv_core::OxEnvPaths::resolve() {
        let state = oxenv_core::OxEnvState::load(&paths).ok();
        let default_ver = state
            .as_ref()
            .and_then(|s| s.default_versions.get("mkcert"))
            .map(String::as_str);
        if let Some(found) = oxenv_core::resolve_mkcert_binary(&paths, default_ver) {
            return Some(found.display().to_string());
        }
    }
    oxenv_core::detector::find_binary(&["mkcert"]).map(|p| p.display().to_string())
}
