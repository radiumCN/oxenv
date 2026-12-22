use std::path::{Path, PathBuf};

use crate::error::{OxEnvError, Result};

/// Standard filesystem layout managed by OxEnv.
#[derive(Debug, Clone)]
pub struct OxEnvPaths {
    pub root: PathBuf,
    pub state_file: PathBuf,
    pub cache_dir: PathBuf,
    pub manifests_dir: PathBuf,
    pub downloads_dir: PathBuf,
    pub logs_dir: PathBuf,
    pub run_dir: PathBuf,
    pub apps_dir: PathBuf,
    pub data_dir: PathBuf,
    pub config_dir: PathBuf,
    pub certs_dir: PathBuf,
}

impl OxEnvPaths {
    /// Resolve OxEnv paths from `OXENV_HOME` if set, otherwise OS data directory.
    pub fn resolve() -> Result<Self> {
        let root = match std::env::var_os("OXENV_HOME") {
            Some(val) if !val.is_empty() => PathBuf::from(val),
            _ => dirs::data_local_dir()
                .or_else(dirs::home_dir)
                .ok_or_else(|| OxEnvError::InvalidPath("cannot determine home directory".into()))?
                .join("oxenv"),
        };

        Ok(Self::from_root(root))
    }

    pub fn from_root(root: PathBuf) -> Self {
        let cache_dir = root.join("cache");
        let config_dir = root.join("config");
        Self {
            state_file: root.join("state.json"),
            manifests_dir: cache_dir.join("manifests"),
            downloads_dir: cache_dir.join("downloads"),
            cache_dir,
            logs_dir: root.join("logs"),
            run_dir: root.join("run"),
            apps_dir: root.join("apps"),
            data_dir: root.join("data"),
            certs_dir: config_dir.join("certs"),
            config_dir,
            root,
        }
    }

    /// Create all required runtime directories if they do not exist.
    pub fn ensure_dirs(&self) -> Result<()> {
        for dir in [
            &self.root,
            &self.cache_dir,
            &self.manifests_dir,
            &self.downloads_dir,
            &self.logs_dir,
            &self.run_dir,
            &self.apps_dir,
            &self.data_dir,
            &self.config_dir,
            &self.certs_dir,
        ] {
            std::fs::create_dir_all(dir).map_err(|source| OxEnvError::Io {
                path: dir.display().to_string(),
                source,
            })?;
        }
        Ok(())
    }

    pub fn log_file(&self, service_id: &str) -> PathBuf {
        self.logs_dir.join(format!("{service_id}.log"))
    }

    pub fn pid_file(&self, service_id: &str) -> PathBuf {
        self.run_dir.join(format!("{service_id}.pid"))
    }

    pub fn service_apps_dir(&self, service_id: &str) -> PathBuf {
        self.apps_dir.join(service_id)
    }

    pub fn service_version_dir(&self, service_id: &str, version: &str) -> PathBuf {
        self.apps_dir.join(service_id).join(version)
    }

    pub fn service_data_dir(&self, service_id: &str, instance: &str) -> PathBuf {
        self.data_dir.join(service_id).join(instance)
    }

    pub fn service_config_dir(&self, service_id: &str) -> PathBuf {
        self.config_dir.join(service_id)
    }

    pub fn root(&self) -> &Path {
        &self.root
    }
}
