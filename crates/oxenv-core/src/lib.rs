pub mod archive;
pub mod catalog;
pub mod config;
pub mod db;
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
pub mod sysenv;
pub mod template;
pub mod updater;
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
pub use db::{
    DatabaseEntry, QueryResult, RedisConnection, RedisKeyDetail, RedisKeySummary, RedisServerInfo,
    SqlConnection, change_sql_password, create_database, drop_database, init_mysql_data_dir,
    list_databases, query_database, redis_delete_key, redis_exec_command, redis_get_key,
    redis_scan_keys, redis_server_info, redis_set_string, resolve_service_tool,
    validate_sql_identifier,
};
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
    AvailableRelease, DEFAULT_UNIFIED_MANIFEST_URL, ManifestEntry, PackageAsset, RemoteManifest,
    current_platform, fetch_available_releases, fetch_available_releases_with_url,
    fetch_checksum_from_url, fetch_custom_manifest, fetch_github_asset_sha256, fetch_node_sha256,
    fetch_unified_manifest, list_supported_release_services, parse_shasums256,
    sample_remote_manifest, validate_download_url,
};
pub use mcp::{MCP_PROTOCOL_VERSION, handle_mcp_message, mcp_tool_definitions, run_mcp_stdio};
pub use port::{PortStatus, discover_listening_pids, inspect_catalog_ports, is_port_listening};
pub use process::{
    clear_service_logs, is_pid_alive, prune_stale_processes, start_managed_process,
    stop_managed_process, tail_service_logs, wait_until_ready,
};
pub use project::{
    DiscoveredProject, PROJECT_CONFIG_FILE, ProjectConfig, ProxyConfig, find_project_config,
    sanitize_domain_label,
};
pub use proxy::{
    ProxyEngine, ProxySyncResult, SiteRecord, generate_mkcert_cert,
    generate_mkcert_cert_with_default, normalize_domain, render_caddyfile, render_nginx_conf,
    resolve_mkcert_binary, sync_proxy_configs, validate_upstream,
};
pub use state::{ManagedProcessRecord, OxEnvState, ProjectRecord};
pub use sysenv::{
    ENV_BEGIN_MARKER, ENV_END_MARKER, merge_unix_rc_content, read_user_path_entries,
    recommended_home_env, render_unix_env_block, update_user_path, validate_env_key,
    validate_env_value, write_user_env_var,
};
pub use template::{
    ServiceConfigFile, ServiceLaunchPlan, init_postgres_data_dir, init_postgres_data_dir_with_auth,
    prepare_service_launch, primary_config_path, read_service_config, render_base_nginx_conf,
    reset_service_config, save_service_config,
};
pub use updater::{
    CURRENT_VERSION, OXENV_REPO, UpdateAsset, UpdateInfo, check_for_update,
    download_update_installer, is_newer_version,
};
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

/// Persisted settings exposed to CLI and desktop `Settings` panel.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OxEnvSettings {
    pub oxenv_home: String,
    pub manifest_url: Option<String>,
    pub auto_write_env: bool,
}

/// Snapshot of user-level environment variables and PATH entries managed by OxEnv.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserEnvSnapshot {
    pub vars: std::collections::BTreeMap<String, String>,
    pub managed_paths: Vec<std::path::PathBuf>,
    pub os_user_path: Vec<String>,
}

/// Result returned by `oxenv up`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectUpReport {
    pub project_name: String,
    pub config_path: std::path::PathBuf,
    pub started_services: Vec<String>,
    pub already_running: Vec<String>,
    pub skipped_services: Vec<String>,
    pub registered_site: Option<String>,
}

/// Result returned by `oxenv down`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectDownReport {
    pub project_name: String,
    pub config_path: std::path::PathBuf,
    pub stopped_services: Vec<String>,
    pub skipped_services: Vec<String>,
}

/// Summary returned by one-click batch start/stop operations.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BatchServiceReport {
    pub affected: Vec<String>,
    pub skipped: Vec<String>,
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
            &state.enabled_services,
        ))
    }

    pub fn list_ports(&self) -> Result<Vec<PortStatus>> {
        let state = self.load_state()?;
        Ok(inspect_catalog_ports(&state.managed_pids()))
    }

    pub fn host_summary(&self) -> Result<HostSummary> {
        let state = self.load_state()?;
        let services = detect_all(
            &self.paths,
            &state.managed_pids(),
            &state.default_versions,
            &state.enabled_services,
        );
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

    pub fn list_supported_release_services(&self) -> Result<Vec<String>> {
        self.list_supported_release_services_with_cache(true)
    }

    pub fn list_supported_release_services_with_cache(
        &self,
        use_cache: bool,
    ) -> Result<Vec<String>> {
        let state = self.load_state()?;
        Ok(list_supported_release_services(
            &self.paths,
            state.manifest_url.as_deref(),
            use_cache,
        ))
    }

    pub fn list_available_releases(
        &self,
        service_id: Option<&str>,
        lts_only: bool,
        limit: usize,
        use_cache: bool,
    ) -> Result<Vec<AvailableRelease>> {
        let state = self.load_state()?;
        let platform = current_platform();
        let entries = fetch_available_releases_with_url(
            &self.paths,
            service_id,
            state.manifest_url.as_deref(),
            use_cache,
        )?;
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
        let auto_env = self.get_settings()?.auto_write_env;
        self.install_version_with_options(
            service_id,
            requested_version,
            use_cache,
            auto_env,
            on_progress,
        )
    }

    pub fn install_version_with_options<F>(
        &self,
        service_id: &str,
        requested_version: &str,
        use_cache: bool,
        auto_env: bool,
        on_progress: F,
    ) -> Result<InstalledVersion>
    where
        F: FnMut(InstallProgress),
    {
        let state = self.load_state()?;
        let platform = current_platform();
        let entries = fetch_available_releases_with_url(
            &self.paths,
            Some(service_id),
            state.manifest_url.as_deref(),
            use_cache,
        )?;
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
                "caddy" | "mailpit" | "mkcert" | "bun" | "deno" => {
                    fetch_github_asset_sha256(service_id, &matched.version, filename)?
                }
                _ => String::new(),
            };
        }

        let mut state = self.load_state()?;
        let mut progress_cb = on_progress;
        let installed = install_package_asset(
            &self.paths,
            &mut state,
            service_id,
            &matched.version,
            &asset,
            |p| {
                if p.phase != InstallPhase::Done {
                    progress_cb(p);
                }
            },
        )?;
        if auto_env {
            progress_cb(InstallProgress {
                service_id: service_id.to_string(),
                version: installed.version.clone(),
                phase: InstallPhase::Activating,
                downloaded_bytes: 0,
                total_bytes: None,
                message: Some("Updating user PATH & environment variables...".to_string()),
            });
            self.apply_version_to_user_env(&installed)?;
        }
        progress_cb(InstallProgress {
            service_id: service_id.to_string(),
            version: installed.version.clone(),
            phase: InstallPhase::Done,
            downloaded_bytes: 0,
            total_bytes: None,
            message: None,
        });
        Ok(installed)
    }

    /// Add an installed version's `bin_dir` to user PATH and write its standard home env var.
    fn apply_version_to_user_env(&self, ver: &InstalledVersion) -> Result<()> {
        let _ = self.add_user_path(&ver.bin_dir)?;
        if let Some(home_key) = recommended_home_env(&ver.service_id) {
            let _ = self.set_user_env_var(home_key, &ver.path.display().to_string())?;
        }
        Ok(())
    }

    pub fn uninstall_version(&self, service_id: &str, version: &str) -> Result<std::path::PathBuf> {
        let old_dir = self.paths.service_version_dir(service_id, version);
        let old_bin = detect_bin_dir(&old_dir);
        let mut state = self.load_state()?;
        let removed = uninstall_version(&self.paths, &mut state, service_id, version)?;

        // Clean up the removed version's bin directory and home env var when present.
        if state
            .user_path_entries
            .iter()
            .any(|p| p == &old_bin || p == &old_dir)
        {
            if state.user_path_entries.iter().any(|p| p == &old_bin) {
                let _ = self.remove_user_path(&old_bin)?;
            }
            if state.user_path_entries.iter().any(|p| p == &old_dir) {
                let _ = self.remove_user_path(&old_dir)?;
            }
        }
        if let Some(home_key) = recommended_home_env(service_id) {
            let latest_state = self.load_state()?;
            if let Some(next_ver) = latest_state.default_versions.get(service_id) {
                let next_dir = self.paths.service_version_dir(service_id, next_ver);
                if next_dir.exists() && latest_state.auto_write_env {
                    let _ = self.set_user_env_var(home_key, &next_dir.display().to_string())?;
                    let _ = self.add_user_path(&detect_bin_dir(&next_dir))?;
                }
            } else if latest_state.user_env.contains_key(home_key) {
                let _ = self.remove_user_env_var(home_key)?;
            }
        }
        Ok(removed)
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
        let prev_default = state.default_versions.get(service_id).cloned();
        let auto_env = state.auto_write_env;
        state.set_default_version(service_id, &matched.version);
        state.save(&self.paths)?;

        if auto_env {
            if let Some(old_ver) = prev_default
                && old_ver != matched.version
            {
                let old_dir = self.paths.service_version_dir(service_id, &old_ver);
                let old_bin = detect_bin_dir(&old_dir);
                if state.user_path_entries.iter().any(|p| p == &old_bin) {
                    let _ = self.remove_user_path(&old_bin)?;
                }
                if state.user_path_entries.iter().any(|p| p == &old_dir) {
                    let _ = self.remove_user_path(&old_dir)?;
                }
            }
            self.apply_version_to_user_env(&matched)?;
        }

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
        let mut state = self.load_state()?;

        let (command, launch_args) = match custom_command {
            Some(cmd) => (cmd, args),
            None => {
                // Prefer OxEnv-installed default version under OXENV_HOME/apps before system PATH.
                let managed_bin = detector::find_managed_binary(
                    &self.paths,
                    &spec,
                    state.default_versions.get(service_id).map(String::as_str),
                );
                let cmd_path = managed_bin
                    .or_else(|| detector::find_binary(spec.binaries))
                    .ok_or_else(|| OxEnvError::ServiceNotInstalled(service_id.into()))?;

                let effective_args = if args.is_empty() {
                    prepare_service_launch(&self.paths, service_id, &state.sites)?.args
                } else {
                    args
                };
                (cmd_path.display().to_string(), effective_args)
            }
        };

        let record =
            start_managed_process(&self.paths, &mut state, service_id, &command, &launch_args)?;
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

    pub fn clear_logs(&self, service_id: &str) -> Result<()> {
        clear_service_logs(&self.paths, service_id)
    }

    pub fn set_service_enabled(&self, service_id: &str, enabled: bool) -> Result<Vec<String>> {
        let spec =
            find_spec(service_id).ok_or_else(|| OxEnvError::UnknownService(service_id.into()))?;
        if !spec.is_daemon {
            return Err(OxEnvError::ServiceNotRunnable {
                service: service_id.into(),
            });
        }
        let mut state = self.load_state()?;
        state.set_service_enabled(service_id, enabled);
        state.save(&self.paths)?;
        Ok(state.enabled_services)
    }

    /// One-click startup for all enabled daemons (or all installed stopped daemons if none are marked enabled).
    pub fn start_enabled_services(&self) -> Result<BatchServiceReport> {
        let services = self.list_services()?;
        let has_marked = services.iter().any(|s| s.is_daemon && s.enabled);

        let mut affected = Vec::new();
        let mut skipped = Vec::new();

        for svc in services {
            if !svc.is_daemon {
                continue;
            }
            if has_marked && !svc.enabled {
                continue;
            }
            if !svc.installed {
                if has_marked {
                    skipped.push(format!("{} (not installed)", svc.id));
                }
                continue;
            }
            if svc.status == ServiceStatus::Running {
                skipped.push(format!("{} (already running)", svc.id));
                continue;
            }
            match self.start_service(&svc.id, None, Vec::new()) {
                Ok(_) => affected.push(svc.id),
                Err(err) => skipped.push(format!("{} ({err})", svc.id)),
            }
        }

        Ok(BatchServiceReport { affected, skipped })
    }

    /// Stop all daemon services managed by OxEnv (never terminates external host processes).
    pub fn stop_all_managed(&self) -> Result<BatchServiceReport> {
        let state = self.load_state()?;
        let ids: Vec<String> = state.managed_processes.keys().cloned().collect();
        let mut affected = Vec::new();
        let mut skipped = Vec::new();
        for id in ids {
            match self.stop_service(&id) {
                Ok(_) => affected.push(id),
                Err(err) => skipped.push(format!("{id} ({err})")),
            }
        }
        Ok(BatchServiceReport { affected, skipped })
    }

    pub fn init_database(&self, service_id: &str, instance: &str) -> Result<std::path::PathBuf> {
        match service_id {
            "postgres" => init_postgres_data_dir(&self.paths, instance),
            other => Err(OxEnvError::UnknownService(format!(
                "init-db is not implemented for '{other}' (supported: postgres)"
            ))),
        }
    }

    pub fn get_settings(&self) -> Result<OxEnvSettings> {
        let state = self.load_state()?;
        Ok(OxEnvSettings {
            oxenv_home: self.paths.root().display().to_string(),
            manifest_url: state.manifest_url,
            auto_write_env: state.auto_write_env,
        })
    }

    pub fn set_manifest_url(&self, url: Option<String>) -> Result<OxEnvSettings> {
        let normalized = url.map(|u| u.trim().to_string()).filter(|u| !u.is_empty());
        if let Some(ref u) = normalized {
            validate_download_url(u)?;
        }
        let mut state = self.load_state()?;
        state.manifest_url = normalized.clone();
        state.save(&self.paths)?;
        Ok(OxEnvSettings {
            oxenv_home: self.paths.root().display().to_string(),
            manifest_url: normalized,
            auto_write_env: state.auto_write_env,
        })
    }

    pub fn set_auto_write_env(&self, enabled: bool) -> Result<OxEnvSettings> {
        let mut state = self.load_state()?;
        state.auto_write_env = enabled;
        state.save(&self.paths)?;
        Ok(OxEnvSettings {
            oxenv_home: self.paths.root().display().to_string(),
            manifest_url: state.manifest_url,
            auto_write_env: enabled,
        })
    }

    pub fn get_user_env(&self) -> Result<UserEnvSnapshot> {
        let state = self.load_state()?;
        Ok(UserEnvSnapshot {
            vars: state.user_env,
            managed_paths: state.user_path_entries,
            os_user_path: read_user_path_entries(),
        })
    }

    pub fn set_user_env_var(&self, key: &str, value: &str) -> Result<UserEnvSnapshot> {
        let key = validate_env_key(key)?;
        validate_env_value(value)?;
        let mut state = self.load_state()?;
        state.user_env.insert(key.clone(), value.to_string());
        write_user_env_var(&key, Some(value))?;
        #[cfg(not(windows))]
        sysenv::sync_unix_rc_env(&state.user_env, &state.user_path_entries)?;
        state.save(&self.paths)?;
        self.get_user_env()
    }

    pub fn remove_user_env_var(&self, key: &str) -> Result<UserEnvSnapshot> {
        let key = validate_env_key(key)?;
        let mut state = self.load_state()?;
        state.user_env.remove(&key);
        write_user_env_var(&key, None)?;
        #[cfg(not(windows))]
        sysenv::sync_unix_rc_env(&state.user_env, &state.user_path_entries)?;
        state.save(&self.paths)?;
        self.get_user_env()
    }

    pub fn add_user_path(&self, dir: &Path) -> Result<UserEnvSnapshot> {
        let mut state = self.load_state()?;
        if !state.user_path_entries.iter().any(|p| p == dir) {
            state.user_path_entries.push(dir.to_path_buf());
        }
        let _ = update_user_path(dir, true)?;
        #[cfg(not(windows))]
        sysenv::sync_unix_rc_env(&state.user_env, &state.user_path_entries)?;
        state.save(&self.paths)?;
        self.get_user_env()
    }

    pub fn remove_user_path(&self, dir: &Path) -> Result<UserEnvSnapshot> {
        let mut state = self.load_state()?;
        state.user_path_entries.retain(|p| p != dir);
        let _ = update_user_path(dir, false)?;
        #[cfg(not(windows))]
        sysenv::sync_unix_rc_env(&state.user_env, &state.user_path_entries)?;
        state.save(&self.paths)?;
        self.get_user_env()
    }

    /// Bring up all services and reverse proxy mappings declared in the nearest `.oxenv.toml`.
    pub fn project_up(&self, start_dir: &Path) -> Result<ProjectUpReport> {
        let discovered = find_project_config(start_dir)?
            .ok_or_else(|| OxEnvError::ProjectConfigNotFound(start_dir.display().to_string()))?;

        let mut started_services = Vec::new();
        let mut already_running = Vec::new();
        let mut skipped_services = Vec::new();

        for service_id in &discovered.config.services {
            let Some(spec) = find_spec(service_id) else {
                skipped_services.push(format!("{service_id} (unknown)"));
                continue;
            };
            let state = self.load_state()?;
            let managed = state.managed_processes.contains_key(service_id);
            let port_busy = spec.default_port.is_some_and(is_port_listening);
            if managed || port_busy {
                already_running.push(service_id.clone());
                continue;
            }
            match self.start_service(service_id, None, Vec::new()) {
                Ok(_) => started_services.push(service_id.clone()),
                Err(err) => skipped_services.push(format!("{service_id} ({err})")),
            }
        }

        let mut registered_site = None;
        if let (Some(domain), Some(proxy)) = (
            discovered.config.domain.clone(),
            discovered.config.proxy.clone(),
        ) {
            let eng = ProxyEngine::parse(&proxy.engine)?;
            let site = self.add_site(domain, proxy.upstream, eng, discovered.config.tls)?;
            let _ = self.sync_proxy_configs()?;
            registered_site = Some(site.domain);
        }

        Ok(ProjectUpReport {
            project_name: discovered.config.name,
            config_path: discovered.config_path,
            started_services,
            already_running,
            skipped_services,
            registered_site,
        })
    }

    /// Stop OxEnv-managed services declared in the nearest `.oxenv.toml` (never kills external services).
    pub fn project_down(&self, start_dir: &Path) -> Result<ProjectDownReport> {
        let discovered = find_project_config(start_dir)?
            .ok_or_else(|| OxEnvError::ProjectConfigNotFound(start_dir.display().to_string()))?;

        let mut stopped_services = Vec::new();
        let mut skipped_services = Vec::new();
        for service_id in &discovered.config.services {
            match self.stop_service(service_id) {
                Ok(_) => stopped_services.push(service_id.clone()),
                Err(OxEnvError::ServiceNotRunning(_)) => {
                    skipped_services.push(format!("{service_id} (not managed)"))
                }
                Err(err) => skipped_services.push(format!("{service_id} ({err})")),
            }
        }

        Ok(ProjectDownReport {
            project_name: discovered.config.name,
            config_path: discovered.config_path,
            stopped_services,
            skipped_services,
        })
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
        let default_mkcert = state.default_versions.get("mkcert").map(String::as_str);
        let (cert_path, key_path) =
            generate_mkcert_cert_with_default(&self.paths, &domain, default_mkcert)?;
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

    /// Export non-ephemeral OxEnv configuration as portable JSON (excludes live PIDs).
    pub fn export_backup_json(&self) -> Result<String> {
        let state = self.load_state()?;
        let backup = OxEnvBackup {
            schema_version: 1,
            manifest_url: state.manifest_url,
            auto_write_env: state.auto_write_env,
            enabled_services: state.enabled_services,
            sites: state.sites,
            projects: state.projects,
            user_env: state.user_env,
            user_path_entries: state.user_path_entries,
        };
        Ok(serde_json::to_string_pretty(&backup)?)
    }

    /// Validate and restore portable OxEnv configuration JSON without touching running PIDs.
    pub fn import_backup_json(&self, raw: &str) -> Result<OxEnvBackup> {
        let backup: OxEnvBackup = serde_json::from_str(raw)?;
        for site in &backup.sites {
            normalize_domain(&site.domain)?;
            validate_upstream(&site.upstream)?;
        }
        for (k, v) in &backup.user_env {
            validate_env_key(k)?;
            validate_env_value(v)?;
        }
        if let Some(url) = backup.manifest_url.as_deref()
            && !url.trim().is_empty()
        {
            validate_download_url(url.trim())?;
        }

        let mut state = self.load_state()?;
        state.manifest_url = backup.manifest_url.clone();
        state.auto_write_env = backup.auto_write_env;
        state.enabled_services = backup
            .enabled_services
            .iter()
            .filter(|id| find_spec(id).is_some())
            .cloned()
            .collect();
        state.sites = backup.sites.clone();
        state.projects = backup.projects.clone();
        state.user_env = backup.user_env.clone();
        state.user_path_entries = backup.user_path_entries.clone();
        state.save(&self.paths)?;
        Ok(backup)
    }
}

/// Portable OxEnv configuration snapshot suitable for backup and migration across machines.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct OxEnvBackup {
    #[serde(default = "default_backup_version")]
    pub schema_version: u32,
    #[serde(default)]
    pub manifest_url: Option<String>,
    #[serde(default = "default_backup_auto_env")]
    pub auto_write_env: bool,
    #[serde(default)]
    pub enabled_services: Vec<String>,
    #[serde(default)]
    pub sites: Vec<SiteRecord>,
    #[serde(default)]
    pub projects: Vec<ProjectRecord>,
    #[serde(default)]
    pub user_env: std::collections::BTreeMap<String, String>,
    #[serde(default)]
    pub user_path_entries: Vec<std::path::PathBuf>,
}

/// Summary returned after upgrading an OxEnv-managed service version.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct UpgradeReport {
    pub installed: InstalledVersion,
    pub removed_versions: Vec<String>,
    /// True when old binary versions were preserved because a stateful database jumped major versions.
    pub skipped_major_db: bool,
    /// Always true: `OXENV_HOME/data/` and `OXENV_HOME/config/` are never removed during version upgrades.
    pub data_preserved: bool,
}

/// Returns true for stateful services whose on-disk data format can break across major versions.
pub fn is_stateful_service(service_id: &str) -> bool {
    matches!(
        service_id,
        "postgres" | "mysql" | "mariadb" | "mongodb" | "redis" | "rabbitmq"
    )
}

fn parse_major_version(ver: &str) -> Option<u64> {
    ver.trim()
        .trim_start_matches('v')
        .split(['.', '-', '+'])
        .next()?
        .parse::<u64>()
        .ok()
}

/// Decide whether `old_ver` may be safely auto-removed when upgrading to `new_ver`.
/// Returns `(should_remove, skipped_due_to_major_db)`.
pub fn evaluate_old_version_cleanup(
    service_id: &str,
    old_ver: &str,
    new_ver: &str,
    remove_old: bool,
) -> (bool, bool) {
    if !remove_old || !is_newer_version(new_ver, old_ver) {
        return (false, false);
    }
    if is_stateful_service(service_id)
        && let (Some(old_major), Some(new_major)) =
            (parse_major_version(old_ver), parse_major_version(new_ver))
        && new_major > old_major
    {
        return (false, true);
    }
    (true, false)
}

impl OxEnvEngine {
    /// Download, verify, activate a newer version, and optionally prune older managed binaries.
    /// Never removes `OXENV_HOME/data/` or `OXENV_HOME/config/`; skips major-version DB binary removal.
    pub fn upgrade_version<F>(
        &self,
        service_id: &str,
        target_version: &str,
        auto_env: bool,
        remove_old: bool,
        on_progress: F,
    ) -> Result<UpgradeReport>
    where
        F: FnMut(InstallProgress),
    {
        let existing_versions = list_installed_versions(&self.paths, service_id, None)?;
        let state = self.load_state()?;
        let was_running = state.managed_processes.contains_key(service_id);
        if was_running {
            let _ = self.stop_service(service_id);
        }

        let installed = self.install_version_with_options(
            service_id,
            target_version,
            true,
            auto_env,
            on_progress,
        )?;
        let activated = self.use_version(service_id, &installed.version)?;

        let mut removed_versions = Vec::new();
        let mut skipped_major_db = false;
        if remove_old {
            for old in existing_versions {
                if old.version == activated.version {
                    continue;
                }
                let (should_remove, skipped_major) = evaluate_old_version_cleanup(
                    service_id,
                    &old.version,
                    &activated.version,
                    true,
                );
                if skipped_major {
                    skipped_major_db = true;
                    continue;
                }
                if should_remove {
                    self.uninstall_version(service_id, &old.version)?;
                    removed_versions.push(old.version);
                }
            }
        }

        Ok(UpgradeReport {
            installed: activated,
            removed_versions,
            skipped_major_db,
            data_preserved: true,
        })
    }
}

fn default_backup_version() -> u32 {
    1
}

fn default_backup_auto_env() -> bool {
    true
}

#[cfg(test)]
mod backup_tests {
    use super::*;

    #[test]
    fn roundtrips_config_backup_and_filters_unknown_services() {
        let temp = std::env::temp_dir().join(format!("oxenv-bak-{}", uuid::Uuid::new_v4()));
        let engine = OxEnvEngine {
            paths: OxEnvPaths::from_root(temp.clone()),
        };
        engine.paths.ensure_dirs().expect("dirs");
        let mut st = OxEnvState {
            enabled_services: vec!["nginx".into()],
            manifest_url: Some("https://example.com/manifest.json".into()),
            ..Default::default()
        };
        st.user_env.insert("FOO".into(), "bar".into());
        st.save(&engine.paths).expect("save");

        let json = engine.export_backup_json().expect("export");
        assert!(json.contains("nginx"));
        assert!(!json.contains("managed_processes"));

        // Inject an unknown service id and verify import sanitizes it.
        let tampered = json.replace("\"nginx\"", "\"nginx\", \"unknown_svc\"");
        let restored = engine.import_backup_json(&tampered).expect("import");
        assert_eq!(
            restored.manifest_url.as_deref(),
            Some("https://example.com/manifest.json")
        );
        let reloaded = engine.load_state().expect("reload");
        assert_eq!(reloaded.enabled_services, vec!["nginx".to_string()]);

        let _ = std::fs::remove_dir_all(&temp);
    }

    #[test]
    fn guards_database_major_version_auto_cleanup() {
        // Runtime: safe to remove older version when opted in.
        assert_eq!(
            evaluate_old_version_cleanup("node", "22.14.0", "24.1.0", true),
            (true, false)
        );
        // Opted out: never remove.
        assert_eq!(
            evaluate_old_version_cleanup("node", "22.14.0", "24.1.0", false),
            (false, false)
        );
        // Database patch/minor upgrade: safe to remove old binary (data/ is separate).
        assert_eq!(
            evaluate_old_version_cleanup("postgres", "17.2", "17.4", true),
            (true, false)
        );
        // Database major upgrade: must preserve old binary for data migration safety.
        assert_eq!(
            evaluate_old_version_cleanup("postgres", "17.4", "18.0", true),
            (false, true)
        );
        assert_eq!(
            evaluate_old_version_cleanup("mysql", "8.2.0", "9.0.0", true),
            (false, true)
        );
    }
}
