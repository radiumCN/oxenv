use std::collections::{BTreeMap, HashMap};
use std::path::PathBuf;

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::config::OxEnvPaths;
use crate::error::{OxEnvError, Result};
use crate::proxy::{ProxyEngine, SiteRecord, normalize_domain, validate_upstream};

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
    #[serde(default)]
    pub executable_name: Option<String>,
    pub command: String,
    pub args: Vec<String>,
    pub started_at: DateTime<Utc>,
    pub log_path: PathBuf,
}

/// Local OxEnv state persisted as JSON under `OXENV_HOME/state.json`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OxEnvState {
    #[serde(default)]
    pub managed_processes: HashMap<String, ManagedProcessRecord>,
    #[serde(default)]
    pub projects: Vec<ProjectRecord>,
    /// Globally activated versions under `OXENV_HOME/apps/<service>/<version>`.
    #[serde(default)]
    pub default_versions: BTreeMap<String, String>,
    /// Managed local reverse proxy / virtual host sites.
    #[serde(default)]
    pub sites: Vec<SiteRecord>,
    /// Optional custom/mirror manifest JSON URL (overridden by `OXENV_MANIFEST_URL`).
    #[serde(default)]
    pub manifest_url: Option<String>,
    /// Daemon service ids toggled on by the user for one-click startup.
    #[serde(default)]
    pub enabled_services: Vec<String>,
    /// User-level environment variables persisted by OxEnv.
    #[serde(default)]
    pub user_env: BTreeMap<String, String>,
    /// Extra bin directories added by OxEnv to user-level PATH.
    #[serde(default)]
    pub user_path_entries: Vec<PathBuf>,
    /// Automatically write PATH and standard home env vars on install/use/uninstall.
    #[serde(default = "default_auto_write_env")]
    pub auto_write_env: bool,
}

impl Default for OxEnvState {
    fn default() -> Self {
        Self {
            managed_processes: HashMap::new(),
            projects: Vec::new(),
            default_versions: BTreeMap::new(),
            sites: Vec::new(),
            manifest_url: None,
            enabled_services: Vec::new(),
            user_env: BTreeMap::new(),
            user_path_entries: Vec::new(),
            auto_write_env: true,
        }
    }
}

fn default_auto_write_env() -> bool {
    true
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

    pub fn set_default_version(&mut self, service_id: &str, version: &str) {
        self.default_versions
            .insert(service_id.to_string(), version.to_string());
    }

    pub fn set_service_enabled(&mut self, service_id: &str, enabled: bool) {
        if enabled {
            if !self.enabled_services.iter().any(|id| id == service_id) {
                self.enabled_services.push(service_id.to_string());
            }
        } else {
            self.enabled_services.retain(|id| id != service_id);
        }
    }

    pub fn upsert_site(
        &mut self,
        domain: String,
        upstream: String,
        engine: ProxyEngine,
        tls: bool,
    ) -> Result<SiteRecord> {
        let domain = normalize_domain(&domain)?;
        let upstream = validate_upstream(&upstream)?;
        if let Some(existing) = self.sites.iter_mut().find(|s| s.domain == domain) {
            existing.upstream = upstream;
            existing.engine = engine;
            existing.tls = tls;
            return Ok(existing.clone());
        }
        let record = SiteRecord::new(domain, upstream, engine, tls)?;
        self.sites.push(record.clone());
        Ok(record)
    }

    pub fn remove_site(&mut self, id_or_domain: &str) -> Result<SiteRecord> {
        let needle = id_or_domain.trim().to_ascii_lowercase();
        let pos = self
            .sites
            .iter()
            .position(|s| s.id == id_or_domain || s.domain == needle)
            .ok_or_else(|| OxEnvError::SiteNotFound(id_or_domain.to_string()))?;
        Ok(self.sites.remove(pos))
    }

    pub fn find_site_mut(&mut self, id_or_domain: &str) -> Result<&mut SiteRecord> {
        let needle = id_or_domain.trim().to_ascii_lowercase();
        self.sites
            .iter_mut()
            .find(|s| s.id == id_or_domain || s.domain == needle)
            .ok_or_else(|| OxEnvError::SiteNotFound(id_or_domain.to_string()))
    }

    pub fn managed_pids(&self) -> HashMap<String, u32> {
        self.managed_processes
            .iter()
            .map(|(k, v)| (k.clone(), v.pid))
            .collect()
    }
}
