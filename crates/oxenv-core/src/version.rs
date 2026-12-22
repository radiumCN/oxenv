use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::config::OxEnvPaths;
use crate::error::{OxEnvError, Result};

/// A locally installed version stored under `OXENV_HOME/apps/<service>/<version>`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstalledVersion {
    pub service_id: String,
    pub version: String,
    pub path: PathBuf,
    pub bin_dir: PathBuf,
    pub is_default: bool,
}

/// Validate a version directory identifier so it cannot escape `apps/<service>`.
pub fn validate_version_name(version: &str) -> Result<()> {
    let trimmed = version.trim();
    if trimmed.is_empty()
        || trimmed == "."
        || trimmed == ".."
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains('\0')
    {
        return Err(OxEnvError::InvalidVersion(version.to_string()));
    }
    Ok(())
}

/// Determine the executable directory for an installed version (`bin/` if present, else root).
pub fn detect_bin_dir(version_dir: &Path) -> PathBuf {
    let bin = version_dir.join("bin");
    if bin.is_dir() {
        bin
    } else {
        version_dir.to_path_buf()
    }
}

/// List all installed versions for a single service, sorted from newest to oldest.
pub fn list_installed_versions(
    paths: &OxEnvPaths,
    service_id: &str,
    default_version: Option<&str>,
) -> Result<Vec<InstalledVersion>> {
    let service_dir = paths.service_apps_dir(service_id);
    if !service_dir.is_dir() {
        return Ok(Vec::new());
    }

    let mut versions = Vec::new();
    let entries = std::fs::read_dir(&service_dir).map_err(|source| OxEnvError::Io {
        path: service_dir.display().to_string(),
        source,
    })?;

    for entry in entries {
        let entry = entry.map_err(|source| OxEnvError::Io {
            path: service_dir.display().to_string(),
            source,
        })?;
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let version = entry.file_name().to_string_lossy().to_string();
        let is_default = default_version.is_some_and(|d| d == version);
        versions.push(InstalledVersion {
            service_id: service_id.to_string(),
            bin_dir: detect_bin_dir(&path),
            path,
            version,
            is_default,
        });
    }

    versions.sort_by(|a, b| compare_versions(&b.version, &a.version));
    Ok(versions)
}

/// List all installed versions across every service under `OXENV_HOME/apps`.
pub fn list_all_installed_versions(
    paths: &OxEnvPaths,
    defaults: &BTreeMap<String, String>,
) -> Result<Vec<InstalledVersion>> {
    if !paths.apps_dir.is_dir() {
        return Ok(Vec::new());
    }
    let mut all = Vec::new();
    let entries = std::fs::read_dir(&paths.apps_dir).map_err(|source| OxEnvError::Io {
        path: paths.apps_dir.display().to_string(),
        source,
    })?;
    let mut service_ids = Vec::new();
    for entry in entries {
        let entry = entry.map_err(|source| OxEnvError::Io {
            path: paths.apps_dir.display().to_string(),
            source,
        })?;
        if entry.path().is_dir() {
            service_ids.push(entry.file_name().to_string_lossy().to_string());
        }
    }
    service_ids.sort();

    for service_id in service_ids {
        let default_ver = defaults.get(&service_id).map(String::as_str);
        all.extend(list_installed_versions(paths, &service_id, default_ver)?);
    }
    Ok(all)
}

/// Match a requested exact or prefix version (e.g. `"22"` -> `"22.14.0"`) against installed entries.
pub fn match_version<'a>(
    installed: &'a [InstalledVersion],
    requested: &str,
) -> Option<&'a InstalledVersion> {
    let req = requested.trim().trim_start_matches('v');
    if let Some(exact) = installed
        .iter()
        .find(|item| item.version.trim_start_matches('v') == req)
    {
        return Some(exact);
    }

    let prefix_dot = format!("{req}.");
    installed
        .iter()
        .filter(|item| {
            let ver = item.version.trim_start_matches('v');
            ver.starts_with(&prefix_dot)
        })
        .max_by(|a, b| compare_versions(&a.version, &b.version))
}

fn version_key(raw: &str) -> (Vec<u64>, String) {
    let trimmed = raw.trim().trim_start_matches('v');
    let core = trimmed.split(['-', '+']).next().unwrap_or(trimmed);
    let nums = core
        .split('.')
        .map(|part| part.parse::<u64>().unwrap_or(0))
        .collect();
    (nums, trimmed.to_string())
}

fn compare_versions(a: &str, b: &str) -> std::cmp::Ordering {
    let (ka, sa) = version_key(a);
    let (kb, sb) = version_key(b);
    let max_len = ka.len().max(kb.len());
    for i in 0..max_len {
        let va = ka.get(i).copied().unwrap_or(0);
        let vb = kb.get(i).copied().unwrap_or(0);
        match va.cmp(&vb) {
            std::cmp::Ordering::Equal => continue,
            other => return other,
        }
    }
    sa.cmp(&sb)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_version_identifiers() {
        assert!(validate_version_name("22.14.0").is_ok());
        assert!(validate_version_name("v1.24.1").is_ok());
        assert!(validate_version_name("").is_err());
        assert!(validate_version_name("../22").is_err());
        assert!(validate_version_name("22/14").is_err());
    }

    #[test]
    fn matches_exact_and_prefix_versions() {
        let temp = std::env::temp_dir().join(format!("oxenv-ver-{}", uuid::Uuid::new_v4()));
        let paths = OxEnvPaths::from_root(temp.clone());
        for ver in ["20.11.0", "22.9.0", "22.14.0"] {
            std::fs::create_dir_all(paths.service_version_dir("node", ver).join("bin"))
                .expect("mkdir ver");
        }
        let list = list_installed_versions(&paths, "node", Some("20.11.0")).expect("list");
        assert_eq!(list.len(), 3);
        assert_eq!(list[0].version, "22.14.0");
        assert_eq!(match_version(&list, "22").unwrap().version, "22.14.0");
        assert_eq!(match_version(&list, "22.9").unwrap().version, "22.9.0");
        assert_eq!(match_version(&list, "20.11.0").unwrap().version, "20.11.0");
        assert!(match_version(&list, "18").is_none());
        let _ = std::fs::remove_dir_all(&temp);
    }
}
