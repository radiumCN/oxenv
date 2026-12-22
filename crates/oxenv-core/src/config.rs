use std::path::{Path, PathBuf};

use crate::error::{OxEnvError, Result};

/// Standard filesystem layout managed by OxEnv.
#[derive(Debug, Clone)]
pub struct OxEnvPaths {
    pub root: PathBuf,
    pub state_file: PathBuf,
    pub logs_dir: PathBuf,
    pub run_dir: PathBuf,
    pub apps_dir: PathBuf,
    pub config_dir: PathBuf,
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
        Self {
            state_file: root.join("state.json"),
            logs_dir: root.join("logs"),
            run_dir: root.join("run"),
            apps_dir: root.join("apps"),
            config_dir: root.join("config"),
            root,
        }
    }

    /// Create all required runtime directories if they do not exist.
    pub fn ensure_dirs(&self) -> Result<()> {
        for dir in [
            &self.root,
            &self.logs_dir,
            &self.run_dir,
            &self.apps_dir,
            &self.config_dir,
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

    pub fn service_config_dir(&self, service_id: &str) -> PathBuf {
        self.config_dir.join(service_id)
    }

    pub fn root(&self) -> &Path {
        &self.root
    }
}
