use std::path::PathBuf;

use oxenv_core::{
    AvailableRelease, DetectedService, HostSummary, InstalledVersion, OxEnvEngine, PortStatus,
    ProjectRecord, ProxyEngine, ProxySyncResult, ResolvedEnv, SiteRecord,
};
use tauri::{AppHandle, Emitter};

fn open_engine() -> Result<OxEnvEngine, String> {
    OxEnvEngine::open().map_err(|e| e.to_string())
}

#[tauri::command]
fn get_host_summary() -> Result<HostSummary, String> {
    open_engine()?.host_summary().map_err(|e| e.to_string())
}

#[tauri::command]
fn list_services() -> Result<Vec<DetectedService>, String> {
    open_engine()?.list_services().map_err(|e| e.to_string())
}

#[tauri::command]
fn list_ports() -> Result<Vec<PortStatus>, String> {
    open_engine()?.list_ports().map_err(|e| e.to_string())
}

#[tauri::command]
fn list_versions(service_id: Option<String>) -> Result<Vec<InstalledVersion>, String> {
    open_engine()?
        .list_versions(service_id.as_deref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn list_available_versions(
    service_id: Option<String>,
    lts_only: Option<bool>,
    limit: Option<usize>,
) -> Result<Vec<AvailableRelease>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        open_engine()?
            .list_available_releases(
                service_id.as_deref(),
                lts_only.unwrap_or(false),
                limit.unwrap_or(12),
                true,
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
) -> Result<InstalledVersion, String> {
    tauri::async_runtime::spawn_blocking(move || {
        open_engine()?
            .install_version(&service_id, &version, true, |progress| {
                let _ = app.emit("oxenv://install-progress", progress);
            })
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn uninstall_version(service_id: String, version: String) -> Result<String, String> {
    open_engine()?
        .uninstall_version(&service_id, &version)
        .map(|p| p.display().to_string())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn use_version(service_id: String, version: String) -> Result<InstalledVersion, String> {
    open_engine()?
        .use_version(&service_id, &version)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn resolve_current_env(path: Option<String>) -> Result<ResolvedEnv, String> {
    let target = match path {
        Some(p) => PathBuf::from(p),
        None => std::env::current_dir().map_err(|e| e.to_string())?,
    };
    open_engine()?.resolve_env(&target).map_err(|e| e.to_string())
}

#[tauri::command]
fn list_projects() -> Result<Vec<ProjectRecord>, String> {
    open_engine()?.list_projects().map_err(|e| e.to_string())
}

#[tauri::command]
fn init_project(path: String, name: Option<String>) -> Result<ProjectRecord, String> {
    let (record, _) = open_engine()?
        .init_project(&PathBuf::from(path), name)
        .map_err(|e| e.to_string())?;
    Ok(record)
}

#[tauri::command]
fn start_service(service_id: String) -> Result<(), String> {
    open_engine()?
        .start_service(&service_id, None, Vec::new())
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn stop_service(service_id: String) -> Result<u32, String> {
    open_engine()?
        .stop_service(&service_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn restart_service(service_id: String) -> Result<(), String> {
    open_engine()?
        .restart_service(&service_id)
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_service_logs(service_id: String, lines: usize) -> Result<Vec<String>, String> {
    open_engine()?
        .service_logs(&service_id, lines)
        .map_err(|e| e.to_string())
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
fn issue_site_cert(id_or_domain: String) -> Result<SiteRecord, String> {
    open_engine()?
        .issue_site_cert(&id_or_domain)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn sync_proxy_configs() -> Result<ProxySyncResult, String> {
    open_engine()?
        .sync_proxy_configs()
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn preview_hosts() -> Result<String, String> {
    open_engine()?.preview_hosts().map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            get_host_summary,
            list_services,
            list_ports,
            list_versions,
            list_available_versions,
            install_version,
            uninstall_version,
            use_version,
            resolve_current_env,
            list_projects,
            init_project,
            start_service,
            stop_service,
            restart_service,
            get_service_logs,
            list_sites,
            add_site,
            remove_site,
            toggle_site,
            issue_site_cert,
            sync_proxy_configs,
            preview_hosts,
        ])
        .run(tauri::generate_context!())
        .expect("error while running OxEnv desktop application");
}
