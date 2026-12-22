use std::path::PathBuf;
use std::process::Command;

use serde::{Deserialize, Serialize};

use crate::catalog::{ServiceCategory, ServiceSpec, builtin_catalog};
use crate::port::is_port_listening;

/// Runtime status of a service or language runtime on the host machine.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ServiceStatus {
    Running,
    Stopped,
    Installed,
    NotInstalled,
}

/// Snapshot of a catalog entry combined with live host detection.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DetectedService {
    pub id: String,
    pub name: String,
    pub category: ServiceCategory,
    pub description: String,
    pub homepage: String,
    pub is_daemon: bool,
    pub installed: bool,
    pub binary_path: Option<PathBuf>,
    pub version: Option<String>,
    pub port: Option<u16>,
    pub port_active: bool,
    pub managed_pid: Option<u32>,
    pub status: ServiceStatus,
}

/// Inspect all services in the built-in catalog on the current host.
pub fn detect_all(managed_pids: &std::collections::HashMap<String, u32>) -> Vec<DetectedService> {
    builtin_catalog()
        .into_iter()
        .map(|spec| {
            let pid = managed_pids.get(spec.id).copied();
            detect_spec(&spec, pid)
        })
        .collect()
}

/// Inspect a single service specification on the host.
pub fn detect_spec(spec: &ServiceSpec, managed_pid: Option<u32>) -> DetectedService {
    let binary_path = find_binary(spec.binaries);
    let version = binary_path
        .as_deref()
        .and_then(|path| probe_version(path, spec.version_args));

    let installed = binary_path.is_some();
    let port_active = spec.default_port.is_some_and(is_port_listening);

    let status = if spec.is_daemon && (port_active || managed_pid.is_some()) {
        ServiceStatus::Running
    } else if installed && spec.is_daemon {
        ServiceStatus::Stopped
    } else if installed {
        ServiceStatus::Installed
    } else {
        ServiceStatus::NotInstalled
    };

    DetectedService {
        id: spec.id.to_string(),
        name: spec.name.to_string(),
        category: spec.category,
        description: spec.description.to_string(),
        homepage: spec.homepage.to_string(),
        is_daemon: spec.is_daemon,
        installed,
        binary_path,
        version,
        port: spec.default_port,
        port_active,
        managed_pid,
        status,
    }
}

/// Locate the first matching binary on `PATH`.
pub fn find_binary(candidates: &[&str]) -> Option<PathBuf> {
    for bin in candidates {
        if let Ok(path) = which::which(bin) {
            return Some(path);
        }
    }
    None
}

fn probe_version(path: &std::path::Path, args: &[&str]) -> Option<String> {
    let output = Command::new(path).args(args).output().ok()?;
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);

    // Some tools (nginx -v, java -version) print version text to stderr.
    let raw = if !stdout.trim().is_empty() {
        stdout.as_ref()
    } else {
        stderr.as_ref()
    };

    raw.lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .map(ToOwned::to_owned)
}
