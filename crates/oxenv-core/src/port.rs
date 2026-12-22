use std::net::{IpAddr, Ipv4Addr, SocketAddr, TcpStream};
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::catalog::builtin_catalog;

/// Status of a local TCP port check.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PortStatus {
    pub port: u16,
    pub service_id: Option<String>,
    pub service_name: Option<String>,
    pub listening: bool,
}

/// Fast non-blocking check whether a local TCP port accepts connections on loopback.
pub fn is_port_listening(port: u16) -> bool {
    let addr = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), port);
    TcpStream::connect_timeout(&addr, Duration::from_millis(80)).is_ok()
}

/// Inspect all default daemon ports defined in the built-in catalog.
pub fn inspect_catalog_ports() -> Vec<PortStatus> {
    builtin_catalog()
        .into_iter()
        .filter_map(|spec| {
            let port = spec.default_port?;
            Some(PortStatus {
                port,
                service_id: Some(spec.id.to_string()),
                service_name: Some(spec.name.to_string()),
                listening: is_port_listening(port),
            })
        })
        .collect()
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
        // After dropping, the port should usually close immediately.
        assert!(!is_port_listening(port));
    }
}
