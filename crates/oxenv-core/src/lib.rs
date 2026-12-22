pub mod catalog;
pub mod config;
pub mod detector;
pub mod error;
pub mod port;
pub mod process;
pub mod project;
pub mod state;

use serde::{Deserialize, Serialize};
use sysinfo::System;

pub use catalog::{ServiceCategory, ServiceSpec, builtin_catalog, find_spec};
pub use config::OxEnvPaths;
pub use detector::{DetectedService, ServiceStatus, detect_all, detect_spec};
pub use error::{OxEnvError, Result};
pub use port::{PortStatus, inspect_catalog_ports, is_port_listening};
pub use process::{
    is_pid_alive, prune_stale_processes, start_managed_process, stop_managed_process,
    tail_service_logs,
};
pub use project::{PROJECT_CONFIG_FILE, ProjectConfig, sanitize_domain_label};
pub use state::{ManagedProcessRecord, OxEnvState, ProjectRecord};

/// Lightweight host overview returned to both CLI and desktop dashboard.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HostSummary {
    pub os: String,
    pub arch: String,
    pub hostname: Option<String>,
    pub total_memory_mb: u64,
    pub used_memory_mb: u64,
    pub cpu_count: usize,
    pub oxenv_home: String,
    pub installed_count: usize,
    pub running_count: usize,
    pub project_count: usize,
}

/// High-level facade combining paths, state, catalog detection, and process control.
pub struct OxEnvEngine {
    pub paths: OxEnvPaths,
}

impl OxEnvEngine {
    pub fn open() -> Result<Self> {
        let paths = OxEnvPaths::resolve()?;
        paths.ensure_dirs()?;
        Ok(Self { paths })
    }

    pub fn with_paths(paths: OxEnvPaths) -> Result<Self> {
        paths.ensure_dirs()?;
        Ok(Self { paths })
    }

    pub fn load_state(&self) -> Result<OxEnvState> {
        let mut state = OxEnvState::load(&self.paths)?;
        prune_stale_processes(&mut state, &self.paths);
        Ok(state)
    }

    pub fn list_services(&self) -> Result<Vec<DetectedService>> {
        let state = self.load_state()?;
        Ok(detect_all(&state.managed_pids()))
    }

    pub fn list_ports(&self) -> Vec<PortStatus> {
        inspect_catalog_ports()
    }

    pub fn host_summary(&self) -> Result<HostSummary> {
        let state = self.load_state()?;
        let services = detect_all(&state.managed_pids());
        let installed_count = services.iter().filter(|s| s.installed).count();
        let running_count = services
            .iter()
            .filter(|s| s.status == ServiceStatus::Running)
            .count();

        let mut sys = System::new();
        sys.refresh_memory();
        sys.refresh_cpu_list(sysinfo::CpuRefreshKind::nothing());

        Ok(HostSummary {
            os: System::long_os_version().unwrap_or_else(|| std::env::consts::OS.to_string()),
            arch: std::env::consts::ARCH.to_string(),
            hostname: System::host_name(),
            total_memory_mb: sys.total_memory() / 1024 / 1024,
            used_memory_mb: sys.used_memory() / 1024 / 1024,
            cpu_count: sys.cpus().len().max(1),
            oxenv_home: self.paths.root().display().to_string(),
            installed_count,
            running_count,
            project_count: state.projects.len(),
        })
    }

    pub fn start_service(
        &self,
        service_id: &str,
        custom_command: Option<String>,
        args: Vec<String>,
    ) -> Result<ManagedProcessRecord> {
        let spec =
            find_spec(service_id).ok_or_else(|| OxEnvError::UnknownService(service_id.into()))?;
        let command = match custom_command {
            Some(cmd) => cmd,
            None => detector::find_binary(spec.binaries)
                .ok_or_else(|| OxEnvError::ServiceNotInstalled(service_id.into()))?
                .display()
                .to_string(),
        };
        let mut state = self.load_state()?;
        start_managed_process(&self.paths, &mut state, service_id, &command, &args)
    }

    pub fn stop_service(&self, service_id: &str) -> Result<u32> {
        let mut state = self.load_state()?;
        stop_managed_process(&self.paths, &mut state, service_id)
    }

    pub fn service_logs(&self, service_id: &str, max_lines: usize) -> Result<Vec<String>> {
        tail_service_logs(&self.paths, service_id, max_lines)
    }

    pub fn init_project(
        &self,
        dir: &std::path::Path,
        name: Option<String>,
    ) -> Result<(ProjectRecord, std::path::PathBuf)> {
        let abs_dir = if dir.is_absolute() {
            dir.to_path_buf()
        } else {
            std::env::current_dir()
                .map_err(|source| OxEnvError::Io {
                    path: dir.display().to_string(),
                    source,
                })?
                .join(dir)
        };

        let project_name = name.unwrap_or_else(|| {
            abs_dir
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| "app".to_string())
        });

        let config = ProjectConfig::template(&project_name);
        let config_path = config.write_to_dir(&abs_dir)?;

        let mut state = self.load_state()?;
        let record = state.register_project(project_name, abs_dir, config.domain, config.tls);
        state.save(&self.paths)?;

        Ok((record, config_path))
    }

    pub fn list_projects(&self) -> Result<Vec<ProjectRecord>> {
        Ok(self.load_state()?.projects)
    }

    pub fn remove_project(&self, id_or_name: &str) -> Result<ProjectRecord> {
        let mut state = self.load_state()?;
        let removed = state.remove_project(id_or_name)?;
        state.save(&self.paths)?;
        Ok(removed)
    }
}
