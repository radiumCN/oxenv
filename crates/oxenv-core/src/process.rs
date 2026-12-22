use std::fs::{File, OpenOptions};
use std::io::{BufRead, BufReader};
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use chrono::Utc;
use sysinfo::{Pid, ProcessesToUpdate, Signal, System};

use crate::config::OxEnvPaths;
use crate::error::{OxEnvError, Result};
use crate::port::is_port_listening;
use crate::state::{ManagedProcessRecord, OxEnvState};

/// Check whether an OS process ID is currently alive.
pub fn is_pid_alive(pid: u32) -> bool {
    let mut sys = System::new();
    let sys_pid = Pid::from_u32(pid);
    sys.refresh_processes(ProcessesToUpdate::Some(&[sys_pid]), true);
    sys.process(sys_pid).is_some()
}

/// Remove stale PID entries whose OS processes are no longer running or were reused.
pub fn prune_stale_processes(state: &mut OxEnvState, paths: &OxEnvPaths) {
    let mut sys = System::new();
    let pids: Vec<Pid> = state
        .managed_processes
        .values()
        .map(|r| Pid::from_u32(r.pid))
        .collect();
    if !pids.is_empty() {
        sys.refresh_processes(ProcessesToUpdate::Some(&pids), true);
    }

    let stale: Vec<String> = state
        .managed_processes
        .iter()
        .filter(|(_, record)| {
            let Some(proc_) = sys.process(Pid::from_u32(record.pid)) else {
                return true;
            };
            if let Some(expected_name) = &record.executable_name {
                let actual = proc_.name().to_string_lossy().to_ascii_lowercase();
                let expected = expected_name.to_ascii_lowercase();
                if actual != expected && !actual.starts_with(&expected) {
                    return true;
                }
            }
            false
        })
        .map(|(id, _)| id.clone())
        .collect();

    for id in stale {
        state.managed_processes.remove(&id);
        let _ = std::fs::remove_file(paths.pid_file(&id));
    }
}

/// Spawn a managed background service process and redirect stdout/stderr to its log file.
pub fn start_managed_process(
    paths: &OxEnvPaths,
    state: &mut OxEnvState,
    service_id: &str,
    command: &str,
    args: &[String],
) -> Result<ManagedProcessRecord> {
    if command.trim().is_empty() {
        return Err(OxEnvError::ServiceNotRunnable {
            service: service_id.to_string(),
        });
    }

    prune_stale_processes(state, paths);

    if let Some(existing) = state.managed_processes.get(service_id) {
        return Err(OxEnvError::ServiceAlreadyRunning(
            service_id.to_string(),
            existing.pid,
        ));
    }

    paths.ensure_dirs()?;
    let log_path = paths.log_file(service_id);
    let stdout_file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&log_path)
        .map_err(|source| OxEnvError::Io {
            path: log_path.display().to_string(),
            source,
        })?;
    let stderr_file = stdout_file.try_clone().map_err(|source| OxEnvError::Io {
        path: log_path.display().to_string(),
        source,
    })?;

    let mut cmd = Command::new(command);
    cmd.args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::from(stdout_file))
        .stderr(Stdio::from(stderr_file));

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let child = cmd
        .spawn()
        .map_err(|err| OxEnvError::Process(format!("failed to spawn '{command}': {err}")))?;

    let pid = child.id();
    let executable_name = Path::new(command)
        .file_name()
        .map(|n| n.to_string_lossy().to_string());

    let pid_file = paths.pid_file(service_id);
    std::fs::write(&pid_file, pid.to_string()).map_err(|source| OxEnvError::Io {
        path: pid_file.display().to_string(),
        source,
    })?;

    let record = ManagedProcessRecord {
        service_id: service_id.to_string(),
        pid,
        executable_name,
        command: command.to_string(),
        args: args.to_vec(),
        started_at: Utc::now(),
        log_path,
    };

    state
        .managed_processes
        .insert(service_id.to_string(), record.clone());
    state.save(paths)?;
    Ok(record)
}

/// Wait briefly for a started process to stay alive (and optionally listen on `port`).
pub fn wait_until_ready(pid: u32, port: Option<u16>, timeout: Duration) -> bool {
    let deadline = Instant::now() + timeout;
    while Instant::now() < deadline {
        if !is_pid_alive(pid) {
            return false;
        }
        match port {
            Some(p) => {
                if is_port_listening(p) {
                    return true;
                }
            }
            None => return true,
        }
        std::thread::sleep(Duration::from_millis(80));
    }
    is_pid_alive(pid)
}

/// Stop a managed background service process gracefully before force-killing.
pub fn stop_managed_process(
    paths: &OxEnvPaths,
    state: &mut OxEnvState,
    service_id: &str,
) -> Result<u32> {
    prune_stale_processes(state, paths);

    let record = state
        .managed_processes
        .remove(service_id)
        .ok_or_else(|| OxEnvError::ServiceNotRunning(service_id.to_string()))?;

    let mut sys = System::new();
    let sys_pid = Pid::from_u32(record.pid);
    sys.refresh_processes(ProcessesToUpdate::Some(&[sys_pid]), true);
    if let Some(process) = sys.process(sys_pid) {
        // Attempt graceful termination first, then fall back to hard kill.
        if !process.kill_with(Signal::Term).unwrap_or(false) {
            process.kill();
        } else {
            let deadline = Instant::now() + Duration::from_secs(3);
            while Instant::now() < deadline && is_pid_alive(record.pid) {
                std::thread::sleep(Duration::from_millis(100));
            }
            if is_pid_alive(record.pid) {
                sys.refresh_processes(ProcessesToUpdate::Some(&[sys_pid]), true);
                if let Some(p) = sys.process(sys_pid) {
                    p.kill();
                }
            }
        }
    }

    let _ = std::fs::remove_file(paths.pid_file(service_id));
    state.save(paths)?;
    Ok(record.pid)
}

/// Return the last `max_lines` lines from a service log file.
pub fn tail_service_logs(
    paths: &OxEnvPaths,
    service_id: &str,
    max_lines: usize,
) -> Result<Vec<String>> {
    let log_path = paths.log_file(service_id);
    if !log_path.exists() {
        return Ok(Vec::new());
    }
    let file = File::open(&log_path).map_err(|source| OxEnvError::Io {
        path: log_path.display().to_string(),
        source,
    })?;
    let reader = BufReader::new(file);
    let mut lines: Vec<String> = reader.lines().map_while(std::result::Result::ok).collect();
    if lines.len() > max_lines {
        let start = lines.len() - max_lines;
        lines.drain(..start);
    }
    Ok(lines)
}

/// Truncate a service log file cleanly (no-op if the file does not exist).
pub fn clear_service_logs(paths: &OxEnvPaths, service_id: &str) -> Result<()> {
    let log_path = paths.log_file(service_id);
    if !log_path.exists() {
        return Ok(());
    }
    std::fs::write(&log_path, "").map_err(|source| OxEnvError::Io {
        path: log_path.display().to_string(),
        source,
    })?;
    Ok(())
}
