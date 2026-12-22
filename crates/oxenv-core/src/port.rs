use std::collections::HashMap;
use std::net::{IpAddr, Ipv4Addr, SocketAddr, TcpStream};
use std::process::Command;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use sysinfo::{Pid, ProcessesToUpdate, System};

use crate::catalog::builtin_catalog;
use crate::detector::ProcessOrigin;

/// Status of a local TCP port check with optional owning process metadata.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PortStatus {
    pub port: u16,
    pub service_id: Option<String>,
    pub service_name: Option<String>,
    pub listening: bool,
    pub pid: Option<u32>,
    pub process_name: Option<String>,
    pub origin: ProcessOrigin,
}

/// Fast non-blocking check whether a local TCP port accepts connections on loopback.
pub fn is_port_listening(port: u16) -> bool {
    let addr = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), port);
    TcpStream::connect_timeout(&addr, Duration::from_millis(25)).is_ok()
}

/// Inspect all default daemon ports defined in the built-in catalog.
pub fn inspect_catalog_ports(managed_pids: &HashMap<String, u32>) -> Vec<PortStatus> {
    let listeners = discover_listening_pids();
    let unique_pids: Vec<Pid> = listeners.values().copied().map(Pid::from_u32).collect();
    let mut sys = System::new();
    if !unique_pids.is_empty() {
        sys.refresh_processes(ProcessesToUpdate::Some(&unique_pids), true);
    }

    builtin_catalog()
        .into_iter()
        .filter_map(|spec| {
            let port = spec.default_port?;
            let pid = listeners.get(&port).copied();
            // Trust the OS listener table when populated instead of blocking on refused loopback connects.
            let listening = if !listeners.is_empty() {
                pid.is_some()
            } else {
                is_port_listening(port)
            };
            let process_name = pid
                .and_then(|p| sys.process(Pid::from_u32(p)))
                .map(|proc_| proc_.name().to_string_lossy().to_string());
            let managed_pid = managed_pids.get(spec.id).copied();
            let origin = if managed_pid.is_some() {
                ProcessOrigin::Managed
            } else if listening {
                ProcessOrigin::External
            } else {
                ProcessOrigin::None
            };

            Some(PortStatus {
                port,
                service_id: Some(spec.id.to_string()),
                service_name: Some(spec.name.to_string()),
                listening,
                pid: pid.or(managed_pid),
                process_name,
                origin,
            })
        })
        .collect()
}

/// Best-effort map of TCP listening port -> owning PID on the current host.
pub fn discover_listening_pids() -> HashMap<u16, u32> {
    #[cfg(windows)]
    {
        discover_windows_netstat_pids()
    }
    #[cfg(not(windows))]
    {
        discover_unix_lsof_pids()
    }
}

#[cfg(windows)]
fn discover_windows_netstat_pids() -> HashMap<u16, u32> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let mut cmd = Command::new("netstat");
    cmd.args(["-ano", "-p", "TCP"])
        .creation_flags(CREATE_NO_WINDOW);
    let Ok(output) = cmd.output() else {
        return HashMap::new();
    };
    let text = String::from_utf8_lossy(&output.stdout);
    parse_windows_netstat(&text)
}

#[cfg(any(windows, test))]
fn parse_windows_netstat(text: &str) -> HashMap<u16, u32> {
    let mut map = HashMap::new();
    for line in text.lines() {
        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.len() < 5 || !parts[0].eq_ignore_ascii_case("TCP") {
            continue;
        }
        if !parts[3].eq_ignore_ascii_case("LISTENING") {
            continue;
        }
        let Some(port) = parts[1]
            .rsplit(':')
            .next()
            .and_then(|s| s.parse::<u16>().ok())
        else {
            continue;
        };
        let Ok(pid) = parts[4].parse::<u32>() else {
            continue;
        };
        map.entry(port).or_insert(pid);
    }
    map
}

#[cfg(not(windows))]
fn discover_unix_lsof_pids() -> HashMap<u16, u32> {
    let Ok(output) = Command::new("lsof")
        .args(["-nP", "-iTCP", "-sTCP:LISTEN"])
        .output()
    else {
        return HashMap::new();
    };
    let text = String::from_utf8_lossy(&output.stdout);
    parse_unix_lsof(&text)
}

#[cfg(any(not(windows), test))]
fn parse_unix_lsof(text: &str) -> HashMap<u16, u32> {
    let mut map = HashMap::new();
    for line in text.lines().skip(1) {
        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.len() < 9 {
            continue;
        }
        let Ok(pid) = parts[1].parse::<u32>() else {
            continue;
        };
        let name_col = parts[8];
        if let Some(port) = name_col
            .rsplit(':')
            .next()
            .and_then(|s| s.parse::<u16>().ok())
        {
            map.entry(port).or_insert(pid);
        }
    }
    map
}

#[cfg(test)]
mod tests {
    use std::net::TcpListener;

    use super::*;

    #[test]
    fn detects_open_loopback_port() {
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind ephemeral port");
        let port = listener.local_addr().expect("local addr").port();
        assert!(is_port_listening(port));
        drop(listener);
        assert!(!is_port_listening(port));
    }

    #[test]
    fn parses_windows_netstat_output() {
        let sample = "\
  Proto  Local Address          Foreign Address        State           PID\n\
  TCP    0.0.0.0:5432           0.0.0.0:0              LISTENING       1234\n\
  TCP    127.0.0.1:6379         0.0.0.0:0              LISTENING       5678\n\
  TCP    127.0.0.1:9000         127.0.0.1:51234        ESTABLISHED     9999\n";
        let map = parse_windows_netstat(sample);
        assert_eq!(map.get(&5432), Some(&1234));
        assert_eq!(map.get(&6379), Some(&5678));
        assert_eq!(map.get(&9000), None);
    }

    #[test]
    fn parses_unix_lsof_output() {
        let sample = "\
COMMAND   PID USER   FD   TYPE DEVICE SIZE/OFF NODE NAME\n\
postgres 4321 dev    6u  IPv4  0x123      0t0  TCP 127.0.0.1:5432 (LISTEN)\n\
redis    8765 dev    7u  IPv6  0x456      0t0  TCP [::1]:6379 (LISTEN)\n";
        let map = parse_unix_lsof(sample);
        assert_eq!(map.get(&5432), Some(&4321));
        assert_eq!(map.get(&6379), Some(&8765));
    }
}
