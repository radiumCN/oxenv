use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::error::{OxEnvError, Result};

pub const PROJECT_CONFIG_FILE: &str = ".oxenv.toml";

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
    /// Project-level environment variables injected into managed shells.
    #[serde(default)]
    pub env: BTreeMap<String, String>,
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
        let cfg = ProjectConfig::template("Demo API");
        let encoded = toml::to_string_pretty(&cfg).expect("serialize");
        let decoded: ProjectConfig = toml::from_str(&encoded).expect("deserialize");
        assert_eq!(decoded.name, "Demo API");
        assert_eq!(decoded.domain.as_deref(), Some("demo-api.test"));
        assert!(decoded.tls);
        assert_eq!(decoded.runtimes.get("node").map(String::as_str), Some("22"));
    }
}
