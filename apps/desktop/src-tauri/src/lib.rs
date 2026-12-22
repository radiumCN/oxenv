use std::path::PathBuf;

use oxenv_core::{DetectedService, HostSummary, OxEnvEngine, PortStatus, ProjectRecord};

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
    Ok(open_engine()?.list_ports())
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
fn get_service_logs(service_id: String, lines: usize) -> Result<Vec<String>, String> {
    open_engine()?
        .service_logs(&service_id, lines)
        .map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            get_host_summary,
            list_services,
            list_ports,
            list_projects,
            init_project,
            start_service,
            stop_service,
            get_service_logs,
        ])
        .run(tauri::generate_context!())
        .expect("error while running OxEnv desktop application");
}
