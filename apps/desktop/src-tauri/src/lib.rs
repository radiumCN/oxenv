use std::path::PathBuf;
use std::sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
};
use std::time::Duration;

use oxenv_core::{
    AvailableRelease, BatchServiceReport, DatabaseEntry, DetectedService, HostSummary,
    InstalledVersion, OxEnvBackup, OxEnvEngine, OxEnvSettings, PortStatus, ProjectDownReport,
    ProjectRecord, ProjectUpReport, ProxyEngine, ProxySyncResult, QueryResult, RedisConnection,
    RedisKeyDetail, RedisKeySummary, RedisServerInfo, ResolvedEnv, ServiceConfigFile, SiteRecord,
    SqlConnection, UpdateAsset, UpdateInfo, UpgradeReport, UserEnvSnapshot,
};
use serde::Serialize;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Default)]
struct LogStreamControl {
    active: std::sync::Mutex<Option<Arc<AtomicBool>>>,
}

#[derive(Clone, Serialize)]
struct LogBatchPayload {
    service_id: String,
    lines: Vec<String>,
}

fn open_engine() -> Result<OxEnvEngine, String> {
    OxEnvEngine::open().map_err(|e| e.to_string())
}

#[derive(Serialize)]
struct BootstrapSnapshot {
    summary: HostSummary,
    services: Vec<DetectedService>,
    versions: Vec<InstalledVersion>,
    ports: Vec<PortStatus>,
    projects: Vec<ProjectRecord>,
    current_env: ResolvedEnv,
    sites: Vec<SiteRecord>,
    settings: OxEnvSettings,
    user_env: UserEnvSnapshot,
}

#[tauri::command]
async fn get_bootstrap_snapshot() -> Result<BootstrapSnapshot, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let engine = open_engine()?;
        let state = engine.load_state().map_err(|e| e.to_string())?;
        let managed_pids = state.managed_pids();
        let services = oxenv_core::detect_all(
            &engine.paths,
            &managed_pids,
            &state.default_versions,
            &state.enabled_services,
        );
        let versions =
            oxenv_core::list_all_installed_versions(&engine.paths, &state.default_versions)
                .map_err(|e| e.to_string())?;
        let ports = oxenv_core::inspect_catalog_ports(&managed_pids);

        let installed_count = services.iter().filter(|s| s.installed).count();
        let running_count = services
            .iter()
            .filter(|s| s.status == oxenv_core::ServiceStatus::Running)
            .count();
        let managed_running_count = services
            .iter()
            .filter(|s| s.origin == oxenv_core::ProcessOrigin::Managed)
            .count();

        let mut sys = sysinfo::System::new();
        sys.refresh_memory();
        sys.refresh_cpu_list(sysinfo::CpuRefreshKind::nothing());

        let summary = HostSummary {
            os: sysinfo::System::long_os_version()
                .unwrap_or_else(|| std::env::consts::OS.to_string()),
            arch: std::env::consts::ARCH.to_string(),
            hostname: sysinfo::System::host_name(),
            total_memory_mb: sys.total_memory() / 1024 / 1024,
            used_memory_mb: sys.used_memory() / 1024 / 1024,
            cpu_count: sys.cpus().len().max(1),
            oxenv_home: engine.paths.root().display().to_string(),
            installed_count,
            running_count,
            managed_running_count,
            project_count: state.projects.len(),
            installed_version_count: versions.len(),
        };

        let cwd = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
        let current_env = oxenv_core::resolve_env(&engine.paths, &state, &cwd)
            .unwrap_or_default();

        let settings = OxEnvSettings {
            oxenv_home: engine.paths.root().display().to_string(),
            manifest_url: state.manifest_url.clone(),
            auto_write_env: state.auto_write_env,
        };
        let user_env = UserEnvSnapshot {
            vars: state.user_env,
            managed_paths: state.user_path_entries,
            os_user_path: Vec::new(),
        };

        Ok(BootstrapSnapshot {
            summary,
            services,
            versions,
            ports,
            projects: state.projects,
            current_env,
            sites: state.sites,
            settings,
            user_env,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn get_host_summary() -> Result<HostSummary, String> {
    tauri::async_runtime::spawn_blocking(|| {
        open_engine()?.host_summary().map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn list_services() -> Result<Vec<DetectedService>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        open_engine()?.list_services().map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn list_ports() -> Result<Vec<PortStatus>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        open_engine()?.list_ports().map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn list_versions(service_id: Option<String>) -> Result<Vec<InstalledVersion>, String> {
    open_engine()?
        .list_versions(service_id.as_deref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn list_supported_release_services(use_cache: Option<bool>) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        open_engine()?
            .list_supported_release_services_with_cache(use_cache.unwrap_or(true))
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn list_available_versions(
    service_id: Option<String>,
    lts_only: Option<bool>,
    limit: Option<usize>,
    use_cache: Option<bool>,
) -> Result<Vec<AvailableRelease>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        open_engine()?
            .list_available_releases(
                service_id.as_deref(),
                lts_only.unwrap_or(false),
                limit.unwrap_or(12),
                use_cache.unwrap_or(true),
            )
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn install_version(
    app: AppHandle,
    service_id: String,
    version: String,
    auto_env: Option<bool>,
) -> Result<InstalledVersion, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let engine = open_engine()?;
        let write_env = match auto_env {
            Some(flag) => flag,
            None => {
                engine
                    .get_settings()
                    .map_err(|e| e.to_string())?
                    .auto_write_env
            }
        };
        engine
            .install_version_with_options(&service_id, &version, true, write_env, |progress| {
                let _ = app.emit("oxenv://install-progress", progress);
            })
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn upgrade_version(
    app: AppHandle,
    service_id: String,
    version: String,
    auto_env: Option<bool>,
    remove_old: Option<bool>,
) -> Result<UpgradeReport, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let engine = open_engine()?;
        let write_env = match auto_env {
            Some(flag) => flag,
            None => {
                engine
                    .get_settings()
                    .map_err(|e| e.to_string())?
                    .auto_write_env
            }
        };
        engine
            .upgrade_version(
                &service_id,
                &version,
                write_env,
                remove_old.unwrap_or(false),
                |progress| {
                    let _ = app.emit("oxenv://install-progress", progress);
                },
            )
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Serialize)]
struct BrewServiceStatus {
    available: bool,
    formula: Option<String>,
    installed_version: Option<String>,
    latest_version: Option<String>,
    outdated: bool,
}

#[cfg(target_os = "macos")]
fn brew_formula_for_service(service_id: &str) -> Option<&'static str> {
    match service_id {
        "nginx" => Some("nginx"),
        "apache" => Some("httpd"),
        "redis" => Some("redis"),
        "php" => Some("php"),
        "mariadb" => Some("mariadb"),
        "memcached" => Some("memcached"),
        "rabbitmq" => Some("rabbitmq"),
        "tomcat" => Some("tomcat"),
        _ => None,
    }
}

#[tauri::command]
async fn get_brew_service_status(service_id: String) -> Result<BrewServiceStatus, String> {
    #[cfg(target_os = "macos")]
    {
        tauri::async_runtime::spawn_blocking(move || {
            let empty = BrewServiceStatus {
                available: false,
                formula: None,
                installed_version: None,
                latest_version: None,
                outdated: false,
            };
            let Some(formula) = brew_formula_for_service(&service_id) else {
                return Ok(empty);
            };
            let Some(brew) = oxenv_core::detector::find_binary(&["brew"]) else {
                return Ok(empty);
            };
            let output = std::process::Command::new(&brew)
                .env("HOMEBREW_NO_AUTO_UPDATE", "1")
                .args(["info", "--json=v2", formula])
                .output()
                .map_err(|e| format!("failed to run brew: {e}"))?;
            if !output.status.success() {
                return Ok(BrewServiceStatus {
                    available: true,
                    formula: Some(formula.to_string()),
                    installed_version: None,
                    latest_version: None,
                    outdated: false,
                });
            }
            let parsed: serde_json::Value = serde_json::from_slice(&output.stdout)
                .map_err(|e| format!("failed to parse brew output: {e}"))?;
            let entry = parsed
                .get("formulae")
                .and_then(|v| v.as_array())
                .and_then(|a| a.first());
            let latest_version = entry
                .and_then(|f| f.get("versions"))
                .and_then(|v| v.get("stable"))
                .and_then(|v| v.as_str())
                .map(ToOwned::to_owned);
            let installed_version = entry
                .and_then(|f| f.get("installed"))
                .and_then(|v| v.as_array())
                .and_then(|a| a.first())
                .and_then(|i| i.get("version"))
                .and_then(|v| v.as_str())
                .map(ToOwned::to_owned);
            let outdated = entry
                .and_then(|f| f.get("outdated"))
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            Ok(BrewServiceStatus {
                available: true,
                formula: Some(formula.to_string()),
                installed_version,
                latest_version,
                outdated,
            })
        })
        .await
        .map_err(|e| e.to_string())?
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = service_id;
        Ok(BrewServiceStatus {
            available: false,
            formula: None,
            installed_version: None,
            latest_version: None,
            outdated: false,
        })
    }
}

#[tauri::command]
async fn brew_install_or_upgrade(
    app: AppHandle,
    service_id: String,
    action: String,
    target_version: Option<String>,
) -> Result<String, String> {
    #[cfg(target_os = "macos")]
    {
        tauri::async_runtime::spawn_blocking(move || {
            let formula = brew_formula_for_service(&service_id).ok_or_else(|| {
                format!("No Homebrew formula configured for service '{service_id}'")
            })?;
            let brew_cmd = match action.as_str() {
                "install" => "install",
                "upgrade" => "upgrade",
                other => return Err(format!("Unsupported Homebrew action: {other}")),
            };
            let brew = oxenv_core::detector::find_binary(&["brew"])
                .ok_or_else(|| "Homebrew (brew) is not installed".to_string())?;
            let label = target_version
                .as_deref()
                .filter(|s| !s.trim().is_empty())
                .unwrap_or(formula)
                .to_string();
            let emit_progress = |phase: oxenv_core::InstallPhase, message: Option<String>| {
                let _ = app.emit(
                    "oxenv://install-progress",
                    oxenv_core::InstallProgress {
                        service_id: service_id.clone(),
                        version: label.clone(),
                        phase,
                        downloaded_bytes: 0,
                        total_bytes: None,
                        message,
                    },
                );
            };
            emit_progress(
                oxenv_core::InstallPhase::Downloading,
                Some(format!("brew {brew_cmd} {formula}")),
            );
            let mut child = match std::process::Command::new(&brew)
                .env("HOMEBREW_NO_AUTO_UPDATE", "1")
                .env("HOMEBREW_NO_INSTALL_CLEANUP", "1")
                .args([brew_cmd, formula])
                .stdout(std::process::Stdio::piped())
                .stderr(std::process::Stdio::piped())
                .spawn()
            {
                Ok(c) => c,
                Err(e) => {
                    emit_progress(oxenv_core::InstallPhase::Done, None);
                    return Err(format!("failed to run brew: {e}"));
                }
            };

            let last_line = std::sync::Arc::new(std::sync::Mutex::new(String::new()));
            let last_err = std::sync::Arc::new(std::sync::Mutex::new(String::new()));
            let phase_state = std::sync::Arc::new(std::sync::Mutex::new(
                oxenv_core::InstallPhase::Downloading,
            ));

            let spawn_reader = |stream: Box<dyn std::io::Read + Send>,
                                is_stderr: bool,
                                app_handle: AppHandle,
                                svc: String,
                                ver: String,
                                last_out: std::sync::Arc<std::sync::Mutex<String>>,
                                last_e: std::sync::Arc<std::sync::Mutex<String>>,
                                cur_phase: std::sync::Arc<
                std::sync::Mutex<oxenv_core::InstallPhase>,
            >| {
                std::thread::spawn(move || {
                    use std::io::{BufRead, BufReader};
                    for raw in BufReader::new(stream).lines().map_while(Result::ok) {
                        let line = raw.trim();
                        if line.is_empty() {
                            continue;
                        }
                        if is_stderr {
                            if let Ok(mut g) = last_e.lock() {
                                *g = line.to_string();
                            }
                        } else if let Ok(mut g) = last_out.lock() {
                            *g = line.to_string();
                        }
                        let next_phase = {
                            let lower = line.to_ascii_lowercase();
                            if lower.contains("pouring ")
                                || lower.contains("unpacking")
                                || lower.contains("extracting")
                            {
                                Some(oxenv_core::InstallPhase::Extracting)
                            } else if lower.contains("summary")
                                || lower.contains("caveats")
                                || lower.contains("linking")
                                || lower.contains("🍺")
                            {
                                Some(oxenv_core::InstallPhase::Activating)
                            } else {
                                None
                            }
                        };
                        let phase = {
                            let mut g = cur_phase
                                .lock()
                                .unwrap_or_else(|e| e.into_inner());
                            if let Some(np) = next_phase {
                                *g = np;
                            }
                            *g
                        };
                        let _ = app_handle.emit(
                            "oxenv://install-progress",
                            oxenv_core::InstallProgress {
                                service_id: svc.clone(),
                                version: ver.clone(),
                                phase,
                                downloaded_bytes: 0,
                                total_bytes: None,
                                message: Some(line.to_string()),
                            },
                        );
                    }
                })
            };

            let stdout_handle = child.stdout.take().map(|s| {
                spawn_reader(
                    Box::new(s),
                    false,
                    app.clone(),
                    service_id.clone(),
                    label.clone(),
                    last_line.clone(),
                    last_err.clone(),
                    phase_state.clone(),
                )
            });
            let stderr_handle = child.stderr.take().map(|s| {
                spawn_reader(
                    Box::new(s),
                    true,
                    app.clone(),
                    service_id.clone(),
                    label.clone(),
                    last_line.clone(),
                    last_err.clone(),
                    phase_state.clone(),
                )
            });

            let status_res = child.wait();
            if let Some(h) = stdout_handle {
                let _ = h.join();
            }
            if let Some(h) = stderr_handle {
                let _ = h.join();
            }
            emit_progress(oxenv_core::InstallPhase::Done, None);

            let status = status_res.map_err(|e| format!("failed to wait for brew: {e}"))?;
            if !status.success() {
                let err_line = last_err
                    .lock()
                    .map(|g| g.clone())
                    .unwrap_or_default();
                let out_line = last_line
                    .lock()
                    .map(|g| g.clone())
                    .unwrap_or_default();
                let detail = if !err_line.is_empty() {
                    err_line
                } else {
                    out_line
                };
                return Err(format!("brew {brew_cmd} {formula} failed: {detail}"));
            }
            Ok(formula.to_string())
        })
        .await
        .map_err(|e| e.to_string())?
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, service_id, action, target_version);
        Err("Homebrew is only supported on macOS".to_string())
    }
}

#[tauri::command]
async fn uninstall_version(service_id: String, version: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        open_engine()?
            .uninstall_version(&service_id, &version)
            .map(|p| p.display().to_string())
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn use_version(service_id: String, version: String) -> Result<InstalledVersion, String> {
    tauri::async_runtime::spawn_blocking(move || {
        open_engine()?
            .use_version(&service_id, &version)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn resolve_current_env(path: Option<String>) -> Result<ResolvedEnv, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let target = match path {
            Some(p) => PathBuf::from(p),
            None => std::env::current_dir().map_err(|e| e.to_string())?,
        };
        open_engine()?
            .resolve_env(&target)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn list_projects() -> Result<Vec<ProjectRecord>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        open_engine()?.list_projects().map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn init_project(path: String, name: Option<String>) -> Result<ProjectRecord, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (record, _) = open_engine()?
            .init_project(&PathBuf::from(path), name)
            .map_err(|e| e.to_string())?;
        Ok(record)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn start_service(service_id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        open_engine()?
            .start_service(&service_id, None, Vec::new())
            .map(|_| ())
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn stop_service(service_id: String) -> Result<u32, String> {
    tauri::async_runtime::spawn_blocking(move || {
        open_engine()?
            .stop_service(&service_id)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn restart_service(service_id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        open_engine()?
            .restart_service(&service_id)
            .map(|_| ())
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn set_service_enabled(service_id: String, enabled: bool) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        open_engine()?
            .set_service_enabled(&service_id, enabled)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn start_enabled_services() -> Result<BatchServiceReport, String> {
    tauri::async_runtime::spawn_blocking(|| {
        open_engine()?
            .start_enabled_services()
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn stop_all_managed() -> Result<BatchServiceReport, String> {
    tauri::async_runtime::spawn_blocking(|| {
        open_engine()?.stop_all_managed().map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn get_service_logs(service_id: String, lines: usize) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        open_engine()?
            .service_logs(&service_id, lines)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn start_log_stream(
    app: AppHandle,
    control: State<'_, LogStreamControl>,
    service_id: String,
    lines: Option<usize>,
) -> Result<(), String> {
    let stop_flag = Arc::new(AtomicBool::new(false));
    {
        let mut guard = control
            .active
            .lock()
            .map_err(|_| "log stream lock poisoned".to_string())?;
        if let Some(prev) = guard.take() {
            prev.store(true, Ordering::Relaxed);
        }
        *guard = Some(stop_flag.clone());
    }

    let max_lines = lines.unwrap_or(120).clamp(10, 500);
    std::thread::spawn(move || {
        let mut last_snapshot: Vec<String> = Vec::new();
        while !stop_flag.load(Ordering::Relaxed) {
            if let Ok(engine) = open_engine()
                && let Ok(current) = engine.service_logs(&service_id, max_lines)
                && current != last_snapshot
            {
                let _ = app.emit(
                    "oxenv://log-lines",
                    LogBatchPayload {
                        service_id: service_id.clone(),
                        lines: current.clone(),
                    },
                );
                last_snapshot = current;
            }
            std::thread::sleep(Duration::from_millis(800));
        }
    });

    Ok(())
}

#[tauri::command]
fn stop_log_stream(control: State<'_, LogStreamControl>) -> Result<(), String> {
    let mut guard = control
        .active
        .lock()
        .map_err(|_| "log stream lock poisoned".to_string())?;
    if let Some(prev) = guard.take() {
        prev.store(true, Ordering::Relaxed);
    }
    Ok(())
}

#[tauri::command]
fn list_sites() -> Result<Vec<SiteRecord>, String> {
    open_engine()?.list_sites().map_err(|e| e.to_string())
}

#[tauri::command]
fn add_site(
    domain: String,
    upstream: String,
    engine: String,
    tls: bool,
) -> Result<SiteRecord, String> {
    let proxy_engine = ProxyEngine::parse(&engine).map_err(|e| e.to_string())?;
    open_engine()?
        .add_site(domain, upstream, proxy_engine, tls)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn remove_site(id_or_domain: String) -> Result<SiteRecord, String> {
    open_engine()?
        .remove_site(&id_or_domain)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn toggle_site(id_or_domain: String, enabled: bool) -> Result<SiteRecord, String> {
    open_engine()?
        .toggle_site(&id_or_domain, enabled)
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn issue_site_cert(id_or_domain: String) -> Result<SiteRecord, String> {
    tauri::async_runtime::spawn_blocking(move || {
        open_engine()?
            .issue_site_cert(&id_or_domain)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn sync_proxy_configs() -> Result<ProxySyncResult, String> {
    tauri::async_runtime::spawn_blocking(|| {
        open_engine()?
            .sync_proxy_configs()
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn preview_hosts() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| {
        open_engine()?.preview_hosts().map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Serialize)]
struct HostsWriteResult {
    path: String,
    domains: Vec<String>,
    elevated: bool,
}

fn locate_helper_binary() -> Option<PathBuf> {
    let exe_name = if cfg!(windows) {
        "oxenv-helper.exe"
    } else {
        "oxenv-helper"
    };

    if let Ok(current) = std::env::current_exe()
        && let Some(dir) = current.parent()
    {
        let sibling = dir.join(exe_name);
        if sibling.is_file() {
            return Some(sibling);
        }
        // macOS .app bundle: Contents/MacOS/<exe> -> Contents/Resources/<helper>
        if let Some(contents) = dir.parent() {
            let res_helper = contents.join("Resources").join(exe_name);
            if res_helper.is_file() {
                return Some(res_helper);
            }
        }
        // Dev layout: apps/desktop/src-tauri/target/<profile> -> <repo>/target/<profile>
        let mut cursor = dir.to_path_buf();
        for _ in 0..5 {
            if let Some(parent) = cursor.parent() {
                cursor = parent.to_path_buf();
                for profile in ["release", "debug"] {
                    let dev_helper = cursor.join("target").join(profile).join(exe_name);
                    if dev_helper.is_file() {
                        return Some(dev_helper);
                    }
                }
            }
        }
    }

    oxenv_core::detector::find_binary(&["oxenv-helper"])
}

#[cfg(target_os = "macos")]
fn posix_single_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\\''"))
}

#[cfg(target_os = "macos")]
fn applescript_escape(value: &str) -> String {
    value.replace('\\', "\\\\").replace('"', "\\\"")
}

fn run_helper_elevated(args: &[String]) -> Result<(), String> {
    let helper = locate_helper_binary().ok_or_else(|| {
        "oxenv-helper binary not found; build it via `cargo build --release -p oxenv-helper`"
            .to_string()
    })?;

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let script = r#"
$argList = @()
if ($env:OXENV_H_ARG0) { $argList += $env:OXENV_H_ARG0 }
if ($env:OXENV_H_ARG1) { $argList += $env:OXENV_H_ARG1 }
if ($env:OXENV_H_ARG2 -ne $null -and $env:OXENV_H_ARG2 -ne '') { $argList += $env:OXENV_H_ARG2 }
$p = Start-Process -FilePath $env:OXENV_HELPER_BIN -ArgumentList $argList -Verb RunAs -Wait -PassThru -WindowStyle Hidden
exit $p.ExitCode
"#;
        let mut cmd = std::process::Command::new("powershell");
        cmd.creation_flags(CREATE_NO_WINDOW)
            .args(["-NoProfile", "-NonInteractive", "-Command", script])
            .env("OXENV_HELPER_BIN", &helper);
        for (idx, val) in args.iter().enumerate() {
            cmd.env(format!("OXENV_H_ARG{idx}"), val);
        }
        let status = cmd.status().map_err(|e| e.to_string())?;
        if !status.success() {
            return Err(format!("elevated helper exited with status {status}"));
        }
        Ok(())
    }

    #[cfg(target_os = "macos")]
    {
        let mut cmd_parts = Vec::with_capacity(args.len() + 1);
        cmd_parts.push(posix_single_quote(&helper.display().to_string()));
        for a in args {
            cmd_parts.push(posix_single_quote(a));
        }
        let shell_cmd = cmd_parts.join(" ");
        let script = format!(
            "do shell script \"{}\" with administrator privileges",
            applescript_escape(&shell_cmd)
        );
        let output = std::process::Command::new("osascript")
            .args(["-e", &script])
            .output()
            .map_err(|e| e.to_string())?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("osascript elevation failed: {}", stderr.trim()));
        }
        Ok(())
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let status = std::process::Command::new("pkexec")
            .arg(&helper)
            .args(args)
            .status()
            .map_err(|e| format!("failed to run pkexec: {e}"))?;
        if !status.success() {
            return Err(format!("pkexec helper exited with status {status}"));
        }
        Ok(())
    }
}

#[tauri::command]
async fn sync_system_hosts_elevated() -> Result<HostsWriteResult, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let engine = open_engine()?;
        let sites = engine.list_sites().map_err(|e| e.to_string())?;
        let mut domains = Vec::new();
        for site in sites {
            if !site.enabled {
                continue;
            }
            let normalized =
                oxenv_core::normalize_domain(&site.domain).map_err(|e| e.to_string())?;
            if !domains.contains(&normalized) {
                domains.push(normalized);
            }
        }
        domains.sort();

        match oxenv_core::sync_system_hosts(&domains) {
            Ok(path) => Ok(HostsWriteResult {
                path: path.display().to_string(),
                domains,
                elevated: false,
            }),
            Err(oxenv_core::OxEnvError::PermissionDenied { .. }) => {
                let joined = domains.join(",");
                run_helper_elevated(&[
                    "hosts-sync".to_string(),
                    "--domains".to_string(),
                    joined,
                ])?;
                Ok(HostsWriteResult {
                    path: oxenv_core::system_hosts_path().display().to_string(),
                    domains,
                    elevated: true,
                })
            }
            Err(err) => Err(err.to_string()),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn install_local_ca_elevated() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let engine = open_engine()?;
        let default_ver = engine
            .load_state()
            .ok()
            .and_then(|s| s.default_versions.get("mkcert").cloned());
        let mkcert = oxenv_core::resolve_mkcert_binary(&engine.paths, default_ver.as_deref())
            .ok_or_else(|| "MKCERT_NOT_INSTALLED".to_string())?;
        // Try running `mkcert -install` directly first (uses native trust prompt on Windows/macOS).
        let output = std::process::Command::new(&mkcert)
            .args(["-install"])
            .output()
            .map_err(|e| e.to_string())?;
        if output.status.success() {
            return Ok("mkcert root CA installed and trusted".to_string());
        }
        // Fall back to allowlisted elevated helper when system trust store requires admin.
        run_helper_elevated(&["cert-install-ca".to_string()])?;
        Ok("mkcert root CA installed with elevation".to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn clear_service_logs(service_id: String) -> Result<(), String> {
    open_engine()?
        .clear_logs(&service_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_settings() -> Result<OxEnvSettings, String> {
    open_engine()?.get_settings().map_err(|e| e.to_string())
}

#[tauri::command]
fn set_manifest_url(url: Option<String>) -> Result<OxEnvSettings, String> {
    open_engine()?
        .set_manifest_url(url)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn set_auto_write_env(enabled: bool) -> Result<OxEnvSettings, String> {
    open_engine()?
        .set_auto_write_env(enabled)
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn clean_cache() -> Result<u64, String> {
    tauri::async_runtime::spawn_blocking(|| {
        open_engine()?.clean_cache().map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn remove_project(id_or_name: String) -> Result<ProjectRecord, String> {
    tauri::async_runtime::spawn_blocking(move || {
        open_engine()?
            .remove_project(&id_or_name)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn project_up(path: String) -> Result<ProjectUpReport, String> {
    tauri::async_runtime::spawn_blocking(move || {
        open_engine()?
            .project_up(&PathBuf::from(path))
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn project_down(path: String) -> Result<ProjectDownReport, String> {
    tauri::async_runtime::spawn_blocking(move || {
        open_engine()?
            .project_down(&PathBuf::from(path))
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn get_user_env() -> Result<UserEnvSnapshot, String> {
    tauri::async_runtime::spawn_blocking(|| {
        open_engine()?.get_user_env().map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn set_user_env_var(key: String, value: String) -> Result<UserEnvSnapshot, String> {
    tauri::async_runtime::spawn_blocking(move || {
        open_engine()?
            .set_user_env_var(&key, &value)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn remove_user_env_var(key: String) -> Result<UserEnvSnapshot, String> {
    tauri::async_runtime::spawn_blocking(move || {
        open_engine()?
            .remove_user_env_var(&key)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn add_user_path(dir: String) -> Result<UserEnvSnapshot, String> {
    tauri::async_runtime::spawn_blocking(move || {
        open_engine()?
            .add_user_path(&PathBuf::from(dir))
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn remove_user_path(dir: String) -> Result<UserEnvSnapshot, String> {
    tauri::async_runtime::spawn_blocking(move || {
        open_engine()?
            .remove_user_path(&PathBuf::from(dir))
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn open_logs_dir() -> Result<(), String> {
    let dir = open_engine()?.paths.logs_dir;
    open_in_os(&dir.display().to_string())
}

#[tauri::command]
fn reveal_path(path: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    if !target.exists() {
        return Err(format!("path does not exist: {path}"));
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let arg = format!("/select,{}", target.display());
        std::process::Command::new("explorer.exe")
            .creation_flags(CREATE_NO_WINDOW)
            .arg(arg)
            .spawn()
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .args(["-R", &target.display().to_string()])
            .spawn()
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let dir = if target.is_dir() {
            target
        } else {
            target.parent().map(PathBuf::from).unwrap_or(target)
        };
        std::process::Command::new("xdg-open")
            .arg(dir)
            .spawn()
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
}

#[tauri::command]
fn open_system_apps_settings() -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        std::process::Command::new("explorer.exe")
            .creation_flags(CREATE_NO_WINDOW)
            .arg("ms-settings:appsfeatures")
            .spawn()
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg("/Applications")
            .spawn()
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        Err("please uninstall externally installed packages using your system package manager".to_string())
    }
}

#[tauri::command]
async fn export_config_backup() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| {
        open_engine()?
            .export_backup_json()
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn import_config_backup(raw: String) -> Result<OxEnvBackup, String> {
    tauri::async_runtime::spawn_blocking(move || {
        open_engine()?
            .import_backup_json(&raw)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn check_for_update() -> Result<UpdateInfo, String> {
    tauri::async_runtime::spawn_blocking(|| {
        oxenv_core::check_for_update().map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn download_and_launch_update(
    app: AppHandle,
    asset: UpdateAsset,
    launch: bool,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let engine = open_engine()?;
        let path = oxenv_core::download_update_installer(&engine.paths, &asset, |progress| {
            let _ = app.emit("oxenv://update-progress", progress);
        })
        .map_err(|e| e.to_string())?;

        if launch {
            launch_downloaded_installer(&path)?;
        }
        Ok(path.display().to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

fn launch_downloaded_installer(path: &std::path::Path) -> Result<(), String> {
    let lower = path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    let allowed = lower.ends_with(".exe")
        || lower.ends_with(".msi")
        || lower.ends_with(".dmg")
        || lower.ends_with(".appimage")
        || lower.ends_with(".deb")
        || lower.ends_with(".rpm")
        || lower.ends_with(".tar.gz");
    if !allowed {
        return Err("downloaded file is not a supported installer format".to_string());
    }

    #[cfg(windows)]
    {
        if lower.ends_with(".exe") {
            std::process::Command::new(path)
                .spawn()
                .map_err(|e| e.to_string())?;
        } else if lower.ends_with(".msi") {
            std::process::Command::new("msiexec")
                .args(["/i"])
                .arg(path)
                .spawn()
                .map_err(|e| e.to_string())?;
        } else {
            open_in_os(&path.display().to_string())?;
        }
        Ok(())
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(path)
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        if lower.ends_with(".appimage") {
            use std::os::unix::fs::PermissionsExt;
            let mut perms = std::fs::metadata(path)
                .map_err(|e| e.to_string())?
                .permissions();
            perms.set_mode(0o755);
            std::fs::set_permissions(path, perms).map_err(|e| e.to_string())?;
            std::process::Command::new(path)
                .spawn()
                .map_err(|e| e.to_string())?;
        } else {
            std::process::Command::new("xdg-open")
                .arg(path)
                .spawn()
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    let lower = url.to_ascii_lowercase();
    if !(lower.starts_with("http://") || lower.starts_with("https://")) {
        return Err("only http:// and https:// URLs are allowed".to_string());
    }
    open_in_os(&url)
}

#[tauri::command]
async fn pick_directory() -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            let script = "Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.ShowNewFolderButton = $true; if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $d.SelectedPath }";
            let output = std::process::Command::new("powershell")
                .creation_flags(CREATE_NO_WINDOW)
                .args(["-NoProfile", "-STA", "-Command", script])
                .output()
                .map_err(|e| e.to_string())?;
            let path = String::from_utf8_lossy(&output.stdout).trim().to_string();
            Ok((!path.is_empty()).then_some(path))
        }
        #[cfg(target_os = "macos")]
        {
            let output = std::process::Command::new("osascript")
                .args(["-e", "POSIX path of (choose folder)"])
                .output()
                .map_err(|e| e.to_string())?;
            let path = String::from_utf8_lossy(&output.stdout).trim().to_string();
            Ok((output.status.success() && !path.is_empty()).then_some(path))
        }
        #[cfg(all(unix, not(target_os = "macos")))]
        {
            let output = std::process::Command::new("zenity")
                .args(["--file-selection", "--directory"])
                .output()
                .map_err(|e| e.to_string())?;
            let path = String::from_utf8_lossy(&output.stdout).trim().to_string();
            Ok((output.status.success() && !path.is_empty()).then_some(path))
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

fn open_in_os(target: &str) -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        std::process::Command::new("cmd")
            .creation_flags(CREATE_NO_WINDOW)
            .args(["/C", "start", "", target])
            .spawn()
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(target)
            .spawn()
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(target)
            .spawn()
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
}

struct TrayItems {
    show: MenuItem<tauri::Wry>,
    start_all: MenuItem<tauri::Wry>,
    stop_all: MenuItem<tauri::Wry>,
    sync_proxy: MenuItem<tauri::Wry>,
    quit: MenuItem<tauri::Wry>,
}

#[tauri::command]
fn set_tray_locale(items: State<'_, TrayItems>, locale: String) -> Result<(), String> {
    if locale == "zh" {
        items.show.set_text("打开 OxEnv").map_err(|e| e.to_string())?;
        items
            .start_all
            .set_text("一键启用服务")
            .map_err(|e| e.to_string())?;
        items
            .stop_all
            .set_text("停止全部托管")
            .map_err(|e| e.to_string())?;
        items
            .sync_proxy
            .set_text("同步反代配置")
            .map_err(|e| e.to_string())?;
        items.quit.set_text("退出").map_err(|e| e.to_string())?;
    } else {
        items.show.set_text("Open OxEnv").map_err(|e| e.to_string())?;
        items
            .start_all
            .set_text("Enable All Services")
            .map_err(|e| e.to_string())?;
        items
            .stop_all
            .set_text("Stop All Managed")
            .map_err(|e| e.to_string())?;
        items
            .sync_proxy
            .set_text("Sync Proxy Configs")
            .map_err(|e| e.to_string())?;
        items.quit.set_text("Quit").map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
async fn init_postgres_db(username: Option<String>, password: Option<String>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let engine = open_engine()?;
        let user = username
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("postgres");
        let pw = password.as_deref().unwrap_or("");
        oxenv_core::init_postgres_data_dir_with_auth(&engine.paths, "default", user, pw)
            .map(|p| p.display().to_string())
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn init_mysql_db(service_id: String, root_password: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let engine = open_engine()?;
        let default_ver = engine
            .load_state()
            .ok()
            .and_then(|s| s.default_versions.get(&service_id).cloned());
        oxenv_core::init_mysql_data_dir(
            &engine.paths,
            &service_id,
            default_ver.as_deref(),
            &root_password,
        )
        .map(|p| p.display().to_string())
        .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn db_list_databases(
    service_id: String,
    conn: SqlConnection,
) -> Result<Vec<DatabaseEntry>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let engine = open_engine()?;
        let default_ver = engine
            .load_state()
            .ok()
            .and_then(|s| s.default_versions.get(&service_id).cloned());
        oxenv_core::list_databases(&engine.paths, &service_id, default_ver.as_deref(), &conn)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn db_create_database(
    service_id: String,
    conn: SqlConnection,
    db_name: String,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let engine = open_engine()?;
        let default_ver = engine
            .load_state()
            .ok()
            .and_then(|s| s.default_versions.get(&service_id).cloned());
        oxenv_core::create_database(
            &engine.paths,
            &service_id,
            default_ver.as_deref(),
            &conn,
            &db_name,
        )
        .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn db_drop_database(
    service_id: String,
    conn: SqlConnection,
    db_name: String,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let engine = open_engine()?;
        let default_ver = engine
            .load_state()
            .ok()
            .and_then(|s| s.default_versions.get(&service_id).cloned());
        oxenv_core::drop_database(
            &engine.paths,
            &service_id,
            default_ver.as_deref(),
            &conn,
            &db_name,
        )
        .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn db_query(
    service_id: String,
    conn: SqlConnection,
    database: Option<String>,
    sql: String,
) -> Result<QueryResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let engine = open_engine()?;
        let default_ver = engine
            .load_state()
            .ok()
            .and_then(|s| s.default_versions.get(&service_id).cloned());
        oxenv_core::query_database(
            &engine.paths,
            &service_id,
            default_ver.as_deref(),
            &conn,
            database.as_deref(),
            &sql,
        )
        .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn db_change_password(
    service_id: String,
    conn: SqlConnection,
    target_user: String,
    new_password: String,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let engine = open_engine()?;
        let default_ver = engine
            .load_state()
            .ok()
            .and_then(|s| s.default_versions.get(&service_id).cloned());
        oxenv_core::change_sql_password(
            &engine.paths,
            &service_id,
            default_ver.as_deref(),
            &conn,
            &target_user,
            &new_password,
        )
        .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn redis_info(conn: RedisConnection) -> Result<RedisServerInfo, String> {
    tauri::async_runtime::spawn_blocking(move || {
        oxenv_core::redis_server_info(&conn).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn redis_scan(
    conn: RedisConnection,
    pattern: String,
    limit: usize,
) -> Result<Vec<RedisKeySummary>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        oxenv_core::redis_scan_keys(&conn, &pattern, limit).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn redis_get(conn: RedisConnection, key: String) -> Result<RedisKeyDetail, String> {
    tauri::async_runtime::spawn_blocking(move || {
        oxenv_core::redis_get_key(&conn, &key).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn redis_set(
    conn: RedisConnection,
    key: String,
    value: String,
    ttl_seconds: Option<u64>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        oxenv_core::redis_set_string(&conn, &key, &value, ttl_seconds).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn redis_del(conn: RedisConnection, key: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        oxenv_core::redis_delete_key(&conn, &key).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn redis_exec(conn: RedisConnection, command: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        oxenv_core::redis_exec_command(&conn, &command).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn read_service_config(service_id: String) -> Result<ServiceConfigFile, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let engine = open_engine()?;
        let sites = engine.list_sites().map_err(|e| e.to_string())?;
        oxenv_core::read_service_config(&engine.paths, &service_id, &sites)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn save_service_config(
    service_id: String,
    content: String,
) -> Result<ServiceConfigFile, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let engine = open_engine()?;
        oxenv_core::save_service_config(&engine.paths, &service_id, &content)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn reset_service_config(service_id: String) -> Result<ServiceConfigFile, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let engine = open_engine()?;
        let sites = engine.list_sites().map_err(|e| e.to_string())?;
        oxenv_core::reset_service_config(&engine.paths, &service_id, &sites)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn open_service_dir(service_id: String, kind: String) -> Result<String, String> {
    if oxenv_core::find_spec(&service_id).is_none() {
        return Err(format!("unknown service id: {service_id}"));
    }
    let paths = open_engine()?.paths;
    let dir = match kind.as_str() {
        "config" => paths.service_config_dir(&service_id),
        "data" => paths.service_data_dir(&service_id, "default"),
        other => return Err(format!("unsupported directory kind: {other}")),
    };
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    open_in_os(&dir.display().to_string())?;
    Ok(dir.display().to_string())
}

#[tauri::command]
async fn kill_port_process(pid: u32) -> Result<(), String> {
    if pid == 0 {
        return Err("invalid PID: 0".to_string());
    }
    if pid == std::process::id() {
        return Err("refusing to terminate OxEnv itself".to_string());
    }
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            let output = std::process::Command::new("taskkill")
                .creation_flags(CREATE_NO_WINDOW)
                .args(["/F", "/PID", &pid.to_string()])
                .output()
                .map_err(|e| e.to_string())?;
            if !output.status.success() {
                let stderr = String::from_utf8_lossy(&output.stderr);
                return Err(format!("taskkill failed for PID {pid}: {}", stderr.trim()));
            }
            Ok(())
        }
        #[cfg(unix)]
        {
            let output = std::process::Command::new("kill")
                .args(["-TERM", &pid.to_string()])
                .output()
                .map_err(|e| e.to_string())?;
            if !output.status.success() {
                let stderr = String::from_utf8_lossy(&output.stderr);
                return Err(format!("kill failed for PID {pid}: {}", stderr.trim()));
            }
            Ok(())
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    let show_item = MenuItem::with_id(app, "show", "Open OxEnv", true, None::<&str>)?;
    let start_all_item =
        MenuItem::with_id(app, "start_all", "Enable All Services", true, None::<&str>)?;
    let stop_all_item =
        MenuItem::with_id(app, "stop_all", "Stop All Managed", true, None::<&str>)?;
    let sync_item = MenuItem::with_id(app, "sync_proxy", "Sync Proxy Configs", true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[&show_item, &start_all_item, &stop_all_item, &sync_item, &quit_item],
    )?;

    app.manage(TrayItems {
        show: show_item,
        start_all: start_all_item,
        stop_all: stop_all_item,
        sync_proxy: sync_item,
        quit: quit_item,
    });

    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .show_menu_on_left_click(false)
        .tooltip("OxEnv — Local Dev Environment")
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            }
            "start_all" => {
                std::thread::spawn(|| {
                    if let Ok(engine) = open_engine() {
                        let _ = engine.start_enabled_services();
                    }
                });
            }
            "stop_all" => {
                std::thread::spawn(|| {
                    if let Ok(engine) = open_engine() {
                        let _ = engine.stop_all_managed();
                    }
                });
            }
            "sync_proxy" => {
                std::thread::spawn(|| {
                    if let Ok(engine) = open_engine() {
                        let _ = engine.sync_proxy_configs();
                    }
                });
            }
            "quit" => {
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
                && let Some(window) = tray.app_handle().get_webview_window("main")
            {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec![]),
        ))
        .manage(LogStreamControl::default())
        .on_window_event(|window, event| {
            // Minimize to system tray when clicking the window close button.
            if let tauri::WindowEvent::CloseRequested { api, .. } = event
                && window.label() == "main"
            {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .setup(|app| {
            setup_tray(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_bootstrap_snapshot,
            get_host_summary,
            list_services,
            list_ports,
            list_versions,
            list_supported_release_services,
            list_available_versions,
            install_version,
            upgrade_version,
            get_brew_service_status,
            brew_install_or_upgrade,
            uninstall_version,
            use_version,
            resolve_current_env,
            list_projects,
            init_project,
            start_service,
            stop_service,
            restart_service,
            set_service_enabled,
            start_enabled_services,
            stop_all_managed,
            get_service_logs,
            start_log_stream,
            stop_log_stream,
            list_sites,
            add_site,
            remove_site,
            toggle_site,
            issue_site_cert,
            sync_proxy_configs,
            preview_hosts,
            sync_system_hosts_elevated,
            install_local_ca_elevated,
            clear_service_logs,
            get_settings,
            set_manifest_url,
            set_auto_write_env,
            clean_cache,
            remove_project,
            project_up,
            project_down,
            get_user_env,
            set_user_env_var,
            remove_user_env_var,
            add_user_path,
            remove_user_path,
            open_logs_dir,
            open_service_dir,
            read_service_config,
            save_service_config,
            reset_service_config,
            init_postgres_db,
            init_mysql_db,
            db_list_databases,
            db_create_database,
            db_drop_database,
            db_query,
            db_change_password,
            redis_info,
            redis_scan,
            redis_get,
            redis_set,
            redis_del,
            redis_exec,
            kill_port_process,
            set_tray_locale,
            reveal_path,
            open_system_apps_settings,
            open_external_url,
            pick_directory,
            export_config_backup,
            import_config_backup,
            check_for_update,
            download_and_launch_update,
        ])
        .build(tauri::generate_context!())
        .expect("error while building OxEnv desktop application")
        .run(|app_handle, event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = event
                && let Some(window) = app_handle.get_webview_window("main")
            {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
            #[cfg(not(target_os = "macos"))]
            let _ = (app_handle, event);
        });
}
