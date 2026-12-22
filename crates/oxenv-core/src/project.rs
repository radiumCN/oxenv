use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::error::{OxEnvError, Result};

pub const PROJECT_CONFIG_FILE: &str = ".oxenv.toml";

/// Optional local reverse proxy routing block inside `.oxenv.toml`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ProxyConfig {
    /// Upstream URL, e.g. `"http://127.0.0.1:3000"`.
    pub upstream: String,
    /// Reverse proxy engine (`"caddy"` or `"nginx"`).
    #[serde(default = "default_proxy_engine")]
    pub engine: String,
}

fn default_proxy_engine() -> String {
    "caddy".to_string()
}

/// Directory-scoped configuration file (`.oxenv.toml`) inspired by FlyEnv project isolation.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ProjectConfig {
    pub name: String,
    #[serde(default)]
    pub domain: Option<String>,
    #[serde(default)]
    pub tls: bool,
    /// Pinned runtime versions, e.g. `node = "22"`, `rust = "1.85"`.
    #[serde(default)]
    pub runtimes: BTreeMap<String, String>,
    /// Required daemon services, e.g. `["postgres", "redis"]`.
    #[serde(default)]
    pub services: Vec<String>,
    /// Optional local reverse proxy mapping.
    #[serde(default)]
    pub proxy: Option<ProxyConfig>,
    /// Project-level environment variables injected into managed shells.
    #[serde(default)]
    pub env: BTreeMap<String, String>,
}

/// A discovered `.oxenv.toml` together with its project root directory.
#[derive(Debug, Clone)]
pub struct DiscoveredProject {
    pub root_dir: PathBuf,
    pub config_path: PathBuf,
    pub config: ProjectConfig,
}

impl ProjectConfig {
    pub fn template(name: impl Into<String>) -> Self {
        let name = name.into();
        let slug = sanitize_domain_label(&name);
        let mut runtimes = BTreeMap::new();
        runtimes.insert("node".into(), "22".into());

        Self {
            name,
            domain: Some(format!("{slug}.test")),
            tls: true,
            runtimes,
            services: vec!["postgres".into(), "redis".into()],
            proxy: None,
            env: BTreeMap::new(),
        }
    }

    pub fn load_from_dir(dir: &Path) -> Result<Self> {
        let path = dir.join(PROJECT_CONFIG_FILE);
        let raw = std::fs::read_to_string(&path).map_err(|source| OxEnvError::Io {
            path: path.display().to_string(),
            source,
        })?;
        Ok(toml::from_str(&raw)?)
    }

    pub fn write_to_dir(&self, dir: &Path) -> Result<PathBuf> {
        std::fs::create_dir_all(dir).map_err(|source| OxEnvError::Io {
            path: dir.display().to_string(),
            source,
        })?;
        let path = dir.join(PROJECT_CONFIG_FILE);
        let content = toml::to_string_pretty(self)?;
        std::fs::write(&path, content).map_err(|source| OxEnvError::Io {
            path: path.display().to_string(),
            source,
        })?;
        Ok(path)
    }
}

/// Walk upward from `start_dir` to find the nearest `.oxenv.toml`.
pub fn find_project_config(start_dir: &Path) -> Result<Option<DiscoveredProject>> {
    let mut current = if start_dir.is_file() {
        start_dir.parent().map(Path::to_path_buf)
    } else {
        Some(start_dir.to_path_buf())
    };

    while let Some(dir) = current {
        let candidate = dir.join(PROJECT_CONFIG_FILE);
        if candidate.is_file() {
            let config = ProjectConfig::load_from_dir(&dir)?;
            return Ok(Some(DiscoveredProject {
                root_dir: dir,
                config_path: candidate,
                config,
            }));
        }
        current = dir.parent().map(Path::to_path_buf);
    }

    Ok(None)
}

/// Convert a project directory or display name into a safe `.test` domain label.
pub fn sanitize_domain_label(input: &str) -> String {
    let label: String = input
        .to_ascii_lowercase()
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' {
                c
            } else {
                '-'
            }
        })
        .collect();
    let trimmed = label.trim_matches('-');
    if trimmed.is_empty() {
        "app".into()
    } else {
        trimmed.into()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitizes_domain_label() {
        assert_eq!(sanitize_domain_label("My Cool_App!"), "my-cool-app");
        assert_eq!(sanitize_domain_label("___"), "app");
    }

    #[test]
    fn roundtrips_project_config_toml() {
        let mut cfg = ProjectConfig::template("Demo API");
        cfg.proxy = Some(ProxyConfig {
            upstream: "http://127.0.0.1:3000".into(),
            engine: "caddy".into(),
        });
        let encoded = toml::to_string_pretty(&cfg).expect("serialize");
        let decoded: ProjectConfig = toml::from_str(&encoded).expect("deserialize");
        assert_eq!(decoded.name, "Demo API");
        assert_eq!(decoded.domain.as_deref(), Some("demo-api.test"));
        assert!(decoded.tls);
        assert_eq!(decoded.runtimes.get("node").map(String::as_str), Some("22"));
        assert_eq!(
            decoded.proxy.as_ref().map(|p| p.upstream.as_str()),
            Some("http://127.0.0.1:3000")
        );
    }

    #[test]
    fn discovers_config_in_ancestor_directory() {
        let temp_root = std::env::temp_dir().join(format!("oxenv-test-{}", uuid::Uuid::new_v4()));
        let nested = temp_root.join("apps").join("api");
        std::fs::create_dir_all(&nested).expect("mkdir nested");

        let cfg = ProjectConfig::template("Nested Demo");
        cfg.write_to_dir(&temp_root).expect("write config");

        let found = find_project_config(&nested)
            .expect("search")
            .expect("should find config");
        assert_eq!(found.root_dir, temp_root);
        assert_eq!(found.config.name, "Nested Demo");

        let _ = std::fs::remove_dir_all(&temp_root);
    }
}
