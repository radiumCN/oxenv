use std::collections::HashMap;
use std::path::PathBuf;

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::config::OxEnvPaths;
use crate::error::{OxEnvError, Result};

/// A user-registered project workspace tracked by OxEnv.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectRecord {
    pub id: String,
    pub name: String,
    pub path: PathBuf,
    pub domain: Option<String>,
    pub tls: bool,
    pub created_at: DateTime<Utc>,
}

/// Persistent metadata for a service process started directly by OxEnv.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ManagedProcessRecord {
    pub service_id: String,
    pub pid: u32,
    pub command: String,
    pub args: Vec<String>,
    pub started_at: DateTime<Utc>,
    pub log_path: PathBuf,
}

/// Local OxEnv state persisted as JSON under `OXENV_HOME/state.json`.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct OxEnvState {
    #[serde(default)]
    pub managed_processes: HashMap<String, ManagedProcessRecord>,
    #[serde(default)]
    pub projects: Vec<ProjectRecord>,
}

impl OxEnvState {
    pub fn load(paths: &OxEnvPaths) -> Result<Self> {
        if !paths.state_file.exists() {
            return Ok(Self::default());
        }
        let raw = std::fs::read_to_string(&paths.state_file).map_err(|source| OxEnvError::Io {
            path: paths.state_file.display().to_string(),
            source,
        })?;
        Ok(serde_json::from_str(&raw)?)
    }

    pub fn save(&self, paths: &OxEnvPaths) -> Result<()> {
        paths.ensure_dirs()?;
        let data = serde_json::to_string_pretty(self)?;
        std::fs::write(&paths.state_file, data).map_err(|source| OxEnvError::Io {
            path: paths.state_file.display().to_string(),
            source,
        })?;
        Ok(())
    }

    pub fn register_project(
        &mut self,
        name: String,
        path: PathBuf,
        domain: Option<String>,
        tls: bool,
    ) -> ProjectRecord {
        if let Some(existing) = self.projects.iter_mut().find(|p| p.path == path) {
            existing.name = name;
            existing.domain = domain;
            existing.tls = tls;
            return existing.clone();
        }
        let record = ProjectRecord {
            id: Uuid::new_v4().to_string(),
            name,
            path,
            domain,
            tls,
            created_at: Utc::now(),
        };
        self.projects.push(record.clone());
        record
    }

    pub fn remove_project(&mut self, id_or_name: &str) -> Result<ProjectRecord> {
        let pos = self
            .projects
            .iter()
            .position(|p| p.id == id_or_name || p.name == id_or_name)
            .ok_or_else(|| OxEnvError::ProjectNotFound(id_or_name.to_string()))?;
        Ok(self.projects.remove(pos))
    }

    pub fn managed_pids(&self) -> HashMap<String, u32> {
        self.managed_processes
            .iter()
            .map(|(k, v)| (k.clone(), v.pid))
            .collect()
    }
}
