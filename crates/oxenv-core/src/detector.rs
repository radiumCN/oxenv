use std::collections::{BTreeMap, HashMap};
use std::path::PathBuf;
use std::process::Command;

use serde::{Deserialize, Serialize};
use sysinfo::{Pid, ProcessesToUpdate, System};

use crate::catalog::{ServiceCategory, ServiceSpec, builtin_catalog};
use crate::config::OxEnvPaths;
use crate::port::{discover_listening_pids, is_port_listening};
use crate::version::list_installed_versions;

/// Runtime status of a service or language runtime on the host machine.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ServiceStatus {
    Running,
    Stopped,
    Installed,
    NotInstalled,
}

/// Ownership of a running daemon process relative to OxEnv.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProcessOrigin {
    Managed,
    External,
    None,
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
    pub default_version: Option<String>,
    pub installed_versions: Vec<String>,
    pub port: Option<u16>,
    pub port_active: bool,
    pub managed_pid: Option<u32>,
    pub owner_pid: Option<u32>,
    pub owner_process: Option<String>,
    pub origin: ProcessOrigin,
    pub status: ServiceStatus,
    #[serde(default)]
    pub enabled: bool,
}

/// Inspect all services in the built-in catalog on the current host.
pub fn detect_all(
    paths: &OxEnvPaths,
    managed_pids: &HashMap<String, u32>,
    default_versions: &BTreeMap<String, String>,
    enabled_services: &[String],
) -> Vec<DetectedService> {
    let listeners = discover_listening_pids();
    let pids: Vec<Pid> = listeners.values().copied().map(Pid::from_u32).collect();
    let mut sys = System::new();
    if !pids.is_empty() {
        sys.refresh_processes(ProcessesToUpdate::Some(&pids), true);
    }

    builtin_catalog()
        .into_iter()
        .map(|spec| {
            let managed_pid = managed_pids.get(spec.id).copied();
            let default_ver = default_versions.get(spec.id).map(String::as_str);
            let installed_versions = list_installed_versions(paths, spec.id, default_ver)
                .unwrap_or_default()
                .into_iter()
                .map(|v| v.version)
                .collect();
            let listener_pid = spec
                .default_port
                .and_then(|port| listeners.get(&port).copied());
            let owner_process = listener_pid
                .and_then(|p| sys.process(Pid::from_u32(p)))
                .map(|proc_| proc_.name().to_string_lossy().to_string());
            let enabled = enabled_services.iter().any(|id| id == spec.id);

            let has_listener_table = !listeners.is_empty();
            detect_spec_with_context(
                &spec,
                managed_pid,
                listener_pid,
                owner_process,
                default_ver.map(ToOwned::to_owned),
                installed_versions,
                enabled,
                has_listener_table,
            )
        })
        .collect()
}

/// Inspect a single service specification on the host.
pub fn detect_spec(spec: &ServiceSpec, managed_pid: Option<u32>) -> DetectedService {
    detect_spec_with_context(
        spec,
        managed_pid,
        None,
        None,
        None,
        Vec::new(),
        false,
        false,
    )
}

#[allow(clippy::too_many_arguments)]
fn detect_spec_with_context(
    spec: &ServiceSpec,
    managed_pid: Option<u32>,
    listener_pid: Option<u32>,
    owner_process: Option<String>,
    default_version: Option<String>,
    installed_versions: Vec<String>,
    enabled: bool,
    has_listener_table: bool,
) -> DetectedService {
    let binary_path = find_binary(spec.binaries);
    let version = binary_path
        .as_deref()
        .and_then(|path| probe_version(path, spec.version_args));

    let installed = binary_path.is_some() || !installed_versions.is_empty();
    let port_active = if has_listener_table {
        listener_pid.is_some()
    } else {
        listener_pid.is_some() || spec.default_port.is_some_and(is_port_listening)
    };
    // Avoid falsely marking uninstalled services that share a default port (e.g. 80/3306/8080) as running.
    let owner_matches_spec = owner_process.as_deref().is_some_and(|proc_name| {
        let p = proc_name.to_ascii_lowercase();
        spec.binaries
            .iter()
            .any(|b| p.starts_with(&b.to_ascii_lowercase()))
    });

    let (status, origin) = if spec.is_daemon && managed_pid.is_some() {
        (ServiceStatus::Running, ProcessOrigin::Managed)
    } else if spec.is_daemon
        && port_active
        && (owner_matches_spec || (installed && owner_process.is_none()))
    {
        (ServiceStatus::Running, ProcessOrigin::External)
    } else if installed && spec.is_daemon {
        (ServiceStatus::Stopped, ProcessOrigin::None)
    } else if installed {
        (ServiceStatus::Installed, ProcessOrigin::None)
    } else {
        (ServiceStatus::NotInstalled, ProcessOrigin::None)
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
        default_version,
        installed_versions,
        port: spec.default_port,
        port_active,
        managed_pid,
        owner_pid: managed_pid.or(listener_pid),
        owner_process,
        origin,
        status,
        enabled,
    }
}

/// Locate the first matching binary on `PATH` (plus common Homebrew/user locations on Unix/macOS
/// so GUI bundles launched from Finder still detect installed runtimes and services).
pub fn find_binary(candidates: &[&str]) -> Option<PathBuf> {
    for bin in candidates {
        if let Ok(path) = which::which(bin) {
            return Some(path);
        }
    }
    #[cfg(unix)]
    {
        let mut extra_dirs = vec![
            PathBuf::from("/opt/homebrew/bin"),
            PathBuf::from("/opt/homebrew/sbin"),
            PathBuf::from("/usr/local/bin"),
            PathBuf::from("/usr/local/sbin"),
        ];
        if let Some(home) = std::env::var_os("HOME") {
            extra_dirs.push(PathBuf::from(home).join(".cargo").join("bin"));
        }
        for dir in extra_dirs {
            for bin in candidates {
                let candidate = dir.join(bin);
                if candidate.is_file() {
                    return Some(candidate);
                }
            }
        }
    }
    None
}

fn probe_version(path: &std::path::Path, args: &[&str]) -> Option<String> {
    let mut cmd = Command::new(path);
    cmd.args(args);

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let output = cmd.output().ok()?;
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
