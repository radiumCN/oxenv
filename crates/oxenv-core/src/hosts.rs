use std::io::ErrorKind;
use std::path::PathBuf;

use crate::error::{OxEnvError, Result};
use crate::proxy::normalize_domain;

pub const HOSTS_BEGIN_MARKER: &str = "# BEGIN OXENV MANAGED";
pub const HOSTS_END_MARKER: &str = "# END OXENV MANAGED";

/// Locate the platform system `hosts` file.
pub fn system_hosts_path() -> PathBuf {
    #[cfg(windows)]
    {
        let root = std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into());
        PathBuf::from(root)
            .join("System32")
            .join("drivers")
            .join("etc")
            .join("hosts")
    }
    #[cfg(not(windows))]
    {
        PathBuf::from("/etc/hosts")
    }
}

/// Render only the managed OxEnv block for a list of domains (validated and deduplicated).
pub fn render_managed_hosts_block(domains: &[String]) -> Result<String> {
    let mut clean = Vec::new();
    for raw in domains {
        let domain = normalize_domain(raw)?;
        if !clean.contains(&domain) {
            clean.push(domain);
        }
    }
    clean.sort();

    if clean.is_empty() {
        return Ok(String::new());
    }

    let mut lines = Vec::with_capacity(clean.len() + 2);
    lines.push(HOSTS_BEGIN_MARKER.to_string());
    for domain in clean {
        lines.push(format!("127.0.0.1 {domain}"));
    }
    lines.push(HOSTS_END_MARKER.to_string());
    Ok(lines.join("\n"))
}

/// Merge a managed OxEnv block into existing `hosts` file content without disturbing other lines.
pub fn merge_hosts_content(existing: &str, domains: &[String]) -> Result<String> {
    let newline = if existing.contains("\r\n") {
        "\r\n"
    } else {
        "\n"
    };
    let block = render_managed_hosts_block(domains)?;

    let mut preserved = Vec::new();
    let mut inside_block = false;
    for line in existing.lines() {
        let trimmed = line.trim();
        if trimmed == HOSTS_BEGIN_MARKER {
            inside_block = true;
            continue;
        }
        if trimmed == HOSTS_END_MARKER {
            inside_block = false;
            continue;
        }
        if !inside_block {
            preserved.push(line);
        }
    }

    // Trim trailing blank lines so repeated syncs stay idempotent.
    while preserved.last().is_some_and(|l| l.trim().is_empty()) {
        preserved.pop();
    }

    let mut out = preserved.join(newline);
    if !out.is_empty() {
        out.push_str(newline);
    }
    if !block.is_empty() {
        if !out.is_empty() {
            out.push_str(newline);
        }
        out.push_str(&block.replace('\n', newline));
        out.push_str(newline);
    }
    Ok(out)
}

/// Preview the merged hosts content without modifying the system file.
pub fn preview_system_hosts(domains: &[String]) -> Result<String> {
    let path = system_hosts_path();
    let existing = std::fs::read_to_string(&path).unwrap_or_default();
    merge_hosts_content(&existing, domains)
}

/// Write the updated managed hosts block to the system hosts file.
/// Returns `OxEnvError::PermissionDenied` when invoked without administrator/root privileges.
pub fn sync_system_hosts(domains: &[String]) -> Result<PathBuf> {
    let path = system_hosts_path();
    let existing = std::fs::read_to_string(&path).map_err(|source| OxEnvError::Io {
        path: path.display().to_string(),
        source,
    })?;
    let merged = merge_hosts_content(&existing, domains)?;
    std::fs::write(&path, merged).map_err(|source| {
        if source.kind() == ErrorKind::PermissionDenied {
            OxEnvError::PermissionDenied {
                path: path.display().to_string(),
            }
        } else {
            OxEnvError::Io {
                path: path.display().to_string(),
                source,
            }
        }
    })?;
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn merges_and_removes_managed_block_idempotently() {
        let base = "127.0.0.1 localhost\n# user comment\n";
        let once =
            merge_hosts_content(base, &["api.test".into(), "web.test".into()]).expect("merge");
        assert!(once.contains("127.0.0.1 localhost"));
        assert!(once.contains("# user comment"));
        assert!(once.contains("127.0.0.1 api.test"));
        assert!(once.contains("127.0.0.1 web.test"));

        let twice =
            merge_hosts_content(&once, &["api.test".into(), "web.test".into()]).expect("merge2");
        assert_eq!(once, twice);

        let updated = merge_hosts_content(&twice, &["docs.test".into()]).expect("update");
        assert!(!updated.contains("api.test"));
        assert!(updated.contains("127.0.0.1 docs.test"));

        let cleared = merge_hosts_content(&updated, &[]).expect("clear");
        assert!(!cleared.contains(HOSTS_BEGIN_MARKER));
        assert!(cleared.contains("127.0.0.1 localhost"));
    }
}
