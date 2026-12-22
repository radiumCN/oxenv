pub mod archive;
pub mod catalog;
pub mod config;
pub mod detector;
pub mod downloader;
pub mod env;
pub mod error;
pub mod hosts;
pub mod manifest;
pub mod mcp;
pub mod port;
pub mod process;
pub mod project;
pub mod proxy;
pub mod state;
pub mod version;

use std::path::Path;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use sysinfo::System;

pub use archive::{
    extract_archive_safe, extract_tar_gz_safe, extract_zip_safe, sanitize_archive_relative_path,
    sha256_file, verify_sha256,
};
pub use catalog::{ServiceCategory, ServiceSpec, builtin_catalog, find_spec};
pub use config::OxEnvPaths;
pub use detector::{DetectedService, ProcessOrigin, ServiceStatus, detect_all, detect_spec};
pub use downloader::{
    InstallPhase, InstallProgress, clean_cache, download_to_file, install_package_asset,
    uninstall_version,
};
pub use env::{
    ResolvedEnv, ResolvedRuntime, ShellKind, exec_in_env, merged_path, render_hook_script,
    render_shell_script, resolve_env,
};
pub use error::{OxEnvError, Result};
pub use hosts::{
    HOSTS_BEGIN_MARKER, HOSTS_END_MARKER, merge_hosts_content, preview_system_hosts,
    render_managed_hosts_block, sync_system_hosts, system_hosts_path,
};
pub use manifest::{
    AvailableRelease, ManifestEntry, PackageAsset, RemoteManifest, current_platform,
    fetch_available_releases, fetch_checksum_from_url, fetch_custom_manifest,
    fetch_github_asset_sha256, fetch_node_sha256, parse_shasums256, validate_download_url,
};
pub use mcp::{MCP_PROTOCOL_VERSION, handle_mcp_message, mcp_tool_definitions, run_mcp_stdio};
pub use port::{PortStatus, discover_listening_pids, inspect_catalog_ports, is_port_listening};
pub use process::{
    is_pid_alive, prune_stale_processes, start_managed_process, stop_managed_process,
    tail_service_logs, wait_until_ready,
};
pub use project::{
    DiscoveredProject, PROJECT_CONFIG_FILE, ProjectConfig, ProxyConfig, find_project_config,
    sanitize_domain_label,
};
pub use proxy::{
    ProxyEngine, ProxySyncResult, SiteRecord, generate_mkcert_cert, normalize_domain,
    render_caddyfile, render_nginx_conf, sync_proxy_configs, validate_upstream,
};
pub use state::{ManagedProcessRecord, OxEnvState, ProjectRecord};
pub use version::{
    InstalledVersion, detect_bin_dir, list_all_installed_versions, list_installed_versions,
    match_version, validate_version_name,
};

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
    pub managed_running_count: usize,
    pub project_count: usize,
    pub installed_version_count: usize,
}

/// High-level facade combining paths, state, catalog detection, versions, and process control.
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
        Ok(detect_all(
            &self.paths,
            &state.managed_pids(),
            &state.default_versions,
        ))
    }

    pub fn list_ports(&self) -> Result<Vec<PortStatus>> {
        let state = self.load_state()?;
        Ok(inspect_catalog_ports(&state.managed_pids()))
    }

    pub fn host_summary(&self) -> Result<HostSummary> {
        let state = self.load_state()?;
        let services = detect_all(&self.paths, &state.managed_pids(), &state.default_versions);
        let installed_count = services.iter().filter(|s| s.installed).count();
        let running_count = services
            .iter()
            .filter(|s| s.status == ServiceStatus::Running)
            .count();
        let managed_running_count = services
            .iter()
            .filter(|s| s.origin == ProcessOrigin::Managed)
            .count();
        let installed_version_count =
            list_all_installed_versions(&self.paths, &state.default_versions)?.len();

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
            managed_running_count,
            project_count: state.projects.len(),
            installed_version_count,
        })
    }

    pub fn list_versions(&self, service_id: Option<&str>) -> Result<Vec<InstalledVersion>> {
        let state = self.load_state()?;
        match service_id {
            Some(id) => {
                let default_ver = state.default_versions.get(id).map(String::as_str);
                list_installed_versions(&self.paths, id, default_ver)
            }
            None => list_all_installed_versions(&self.paths, &state.default_versions),
        }
    }

    pub fn list_available_releases(
        &self,
        service_id: Option<&str>,
        lts_only: bool,
        limit: usize,
        use_cache: bool,
    ) -> Result<Vec<AvailableRelease>> {
        let platform = current_platform();
        let entries = fetch_available_releases(&self.paths, service_id, use_cache)?;
        let installed_all = self.list_versions(service_id)?;

        let mut results = Vec::new();
        for entry in entries {
            if lts_only && !entry.lts {
                continue;
            }
            let Some(asset) = entry.assets.get(platform).cloned() else {
                continue;
            };
            let installed = installed_all
                .iter()
                .any(|v| v.service_id == entry.service_id && v.version == entry.version);
            results.push(AvailableRelease {
                service_id: entry.service_id,
                version: entry.version,
                lts: entry.lts,
                released_at: entry.released_at,
                platform: platform.to_string(),
                installed,
                asset,
            });
            if limit > 0 && results.len() >= limit {
                break;
            }
        }
        Ok(results)
    }

    pub fn install_version<F>(
        &self,
        service_id: &str,
        requested_version: &str,
        use_cache: bool,
        on_progress: F,
    ) -> Result<InstalledVersion>
    where
        F: FnMut(InstallProgress),
    {
        let platform = current_platform();
        let entries = fetch_available_releases(&self.paths, Some(service_id), use_cache)?;
        let req = requested_version.trim().trim_start_matches('v');
        let prefix_dot = format!("{req}.");

        let matched = entries
            .into_iter()
            .find(|e| {
                let ver = e.version.trim_start_matches('v');
                (ver == req || ver.starts_with(&prefix_dot)) && e.assets.contains_key(platform)
            })
            .ok_or_else(|| OxEnvError::ReleaseNotFound {
                service: service_id.to_string(),
                version: requested_version.to_string(),
                platform: platform.to_string(),
            })?;

        let mut asset =
            matched
                .assets
                .get(platform)
                .cloned()
                .ok_or_else(|| OxEnvError::ReleaseNotFound {
                    service: service_id.to_string(),
                    version: matched.version.clone(),
                    platform: platform.to_string(),
                })?;

        // Lazily fetch official SHA-256 checksums when digest isn't embedded in the index.
        if asset.sha256.trim().is_empty() {
            let filename = asset
                .url
                .rsplit('/')
                .next()
                .ok_or_else(|| OxEnvError::InvalidPath(asset.url.clone()))?;
            asset.sha256 = match service_id {
                "node" => fetch_node_sha256(&matched.version, filename)?,
                "caddy" | "mailpit" => {
                    fetch_github_asset_sha256(service_id, &matched.version, filename)?
                }
                _ => String::new(),
            };
        }

        let mut state = self.load_state()?;
        install_package_asset(
            &self.paths,
            &mut state,
            service_id,
            &matched.version,
            &asset,
            on_progress,
        )
    }

    pub fn uninstall_version(&self, service_id: &str, version: &str) -> Result<std::path::PathBuf> {
        let mut state = self.load_state()?;
        uninstall_version(&self.paths, &mut state, service_id, version)
    }

    pub fn clean_cache(&self) -> Result<u64> {
        clean_cache(&self.paths)
    }

    pub fn use_version(&self, service_id: &str, version: &str) -> Result<InstalledVersion> {
        validate_version_name(version)?;
        let installed = list_installed_versions(&self.paths, service_id, None)?;
        let matched = match_version(&installed, version).cloned().ok_or_else(|| {
            OxEnvError::VersionNotInstalled {
                service: service_id.to_string(),
                version: version.to_string(),
            }
        })?;

        let mut state = self.load_state()?;
        state.set_default_version(service_id, &matched.version);
        state.save(&self.paths)?;

        Ok(InstalledVersion {
            is_default: true,
            ..matched
        })
    }

    pub fn resolve_env(&self, start_dir: &Path) -> Result<ResolvedEnv> {
        let state = self.load_state()?;
        resolve_env(&self.paths, &state, start_dir)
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
        let record = start_managed_process(&self.paths, &mut state, service_id, &command, &args)?;
        let ready = wait_until_ready(record.pid, spec.default_port, Duration::from_millis(400));
        if !ready && !is_pid_alive(record.pid) {
            let tail = tail_service_logs(&self.paths, service_id, 10)
                .unwrap_or_default()
                .join("\n");
            prune_stale_processes(&mut state, &self.paths);
            let _ = state.save(&self.paths);
            return Err(OxEnvError::Process(format!(
                "service '{service_id}' exited immediately after start.\n{tail}"
            )));
        }
        Ok(record)
    }

    pub fn stop_service(&self, service_id: &str) -> Result<u32> {
        let mut state = self.load_state()?;
        stop_managed_process(&self.paths, &mut state, service_id)
    }

    pub fn restart_service(&self, service_id: &str) -> Result<ManagedProcessRecord> {
        let state = self.load_state()?;
        let existing = state.managed_processes.get(service_id).cloned();
        if existing.is_some() {
            let _ = self.stop_service(service_id)?;
        }
        match existing {
            Some(prev) => self.start_service(service_id, Some(prev.command), prev.args),
            None => self.start_service(service_id, None, Vec::new()),
        }
    }

    pub fn service_logs(&self, service_id: &str, max_lines: usize) -> Result<Vec<String>> {
        tail_service_logs(&self.paths, service_id, max_lines)
    }

    pub fn init_project(
        &self,
        dir: &Path,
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

    pub fn list_sites(&self) -> Result<Vec<SiteRecord>> {
        Ok(self.load_state()?.sites)
    }

    pub fn add_site(
        &self,
        domain: String,
        upstream: String,
        engine: ProxyEngine,
        tls: bool,
    ) -> Result<SiteRecord> {
        let mut state = self.load_state()?;
        let site = state.upsert_site(domain, upstream, engine, tls)?;
        state.save(&self.paths)?;
        Ok(site)
    }

    pub fn remove_site(&self, id_or_domain: &str) -> Result<SiteRecord> {
        let mut state = self.load_state()?;
        let removed = state.remove_site(id_or_domain)?;
        state.save(&self.paths)?;
        Ok(removed)
    }

    pub fn toggle_site(&self, id_or_domain: &str, enabled: bool) -> Result<SiteRecord> {
        let mut state = self.load_state()?;
        let site = state.find_site_mut(id_or_domain)?;
        site.enabled = enabled;
        let updated = site.clone();
        state.save(&self.paths)?;
        Ok(updated)
    }

    pub fn issue_site_cert(&self, id_or_domain: &str) -> Result<SiteRecord> {
        let mut state = self.load_state()?;
        let domain = state.find_site_mut(id_or_domain)?.domain.clone();
        let (cert_path, key_path) = generate_mkcert_cert(&self.paths, &domain)?;
        let site = state.find_site_mut(id_or_domain)?;
        site.cert_path = Some(cert_path);
        site.key_path = Some(key_path);
        site.tls = true;
        let updated = site.clone();
        state.save(&self.paths)?;
        Ok(updated)
    }

    pub fn sync_proxy_configs(&self) -> Result<ProxySyncResult> {
        let state = self.load_state()?;
        sync_proxy_configs(&self.paths, &state.sites)
    }

    pub fn enabled_site_domains(&self) -> Result<Vec<String>> {
        let state = self.load_state()?;
        Ok(state
            .sites
            .into_iter()
            .filter(|s| s.enabled)
            .map(|s| s.domain)
            .collect())
    }

    pub fn preview_hosts(&self) -> Result<String> {
        let domains = self.enabled_site_domains()?;
        preview_system_hosts(&domains)
    }

    pub fn sync_hosts(&self) -> Result<std::path::PathBuf> {
        let domains = self.enabled_site_domains()?;
        sync_system_hosts(&domains)
    }
}
