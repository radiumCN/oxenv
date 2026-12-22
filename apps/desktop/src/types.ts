export type ServiceCategory =
  | "runtime"
  | "web_server"
  | "database"
  | "cache"
  | "queue"
  | "tool";

export type ServiceStatus =
  | "running"
  | "stopped"
  | "installed"
  | "not_installed";

export type ProcessOrigin = "managed" | "external" | "none";

export interface DetectedService {
  id: string;
  name: string;
  category: ServiceCategory;
  description: string;
  homepage: string;
  is_daemon: boolean;
  installed: boolean;
  binary_path: string | null;
  version: string | null;
  default_version: string | null;
  installed_versions: string[];
  port: number | null;
  port_active: boolean;
  managed_pid: number | null;
  owner_pid: number | null;
  owner_process: string | null;
  origin: ProcessOrigin;
  status: ServiceStatus;
  enabled: boolean;
}

export interface BatchServiceReport {
  affected: string[];
  skipped: string[];
}

export interface HostSummary {
  os: string;
  arch: string;
  hostname: string | null;
  total_memory_mb: number;
  used_memory_mb: number;
  cpu_count: number;
  oxenv_home: string;
  installed_count: number;
  running_count: number;
  managed_running_count: number;
  project_count: number;
  installed_version_count: number;
}

export interface PortStatus {
  port: number;
  service_id: string | null;
  service_name: string | null;
  listening: boolean;
  pid: number | null;
  process_name: string | null;
  origin: ProcessOrigin;
}

export interface InstalledVersion {
  service_id: string;
  version: string;
  path: string;
  bin_dir: string;
  is_default: boolean;
}

export interface AvailableRelease {
  service_id: string;
  version: string;
  lts: boolean;
  released_at: string | null;
  platform: string;
  installed: boolean;
}

export interface BrewServiceStatus {
  available: boolean;
  formula: string | null;
  installed_version: string | null;
  latest_version: string | null;
  outdated: boolean;
}

export interface InstallProgress {
  service_id: string;
  version: string;
  phase: "downloading" | "verifying" | "extracting" | "activating" | "done";
  downloaded_bytes: number;
  total_bytes: number | null;
  message?: string | null;
}

export interface ResolvedRuntime {
  service_id: string;
  requested: string;
  resolved_version: string;
  bin_dir: string;
  source: string;
}

export interface ResolvedEnv {
  project_name: string | null;
  project_root: string | null;
  config_path: string | null;
  prepend_paths: string[];
  resolved_runtimes: ResolvedRuntime[];
  missing_runtimes: Record<string, string>;
  env_vars: Record<string, string>;
}

export interface ProjectRecord {
  id: string;
  name: string;
  path: string;
  domain: string | null;
  tls: boolean;
  created_at: string;
}

export type ProxyEngine = "caddy" | "nginx";

export interface SiteRecord {
  id: string;
  domain: string;
  upstream: string;
  engine: ProxyEngine;
  tls: boolean;
  cert_path: string | null;
  key_path: string | null;
  enabled: boolean;
  created_at: string;
}

export interface ProxySyncResult {
  caddyfile_path: string;
  nginx_conf_path: string;
  caddy_site_count: number;
  nginx_site_count: number;
  caddyfile_preview: string;
  nginx_preview: string;
}

export interface OxEnvSettings {
  oxenv_home: string;
  manifest_url: string | null;
  auto_write_env: boolean;
}

export interface ProjectUpReport {
  project_name: string;
  config_path: string;
  started_services: string[];
  already_running: string[];
  skipped_services: string[];
  registered_site: string | null;
}

export interface ProjectDownReport {
  project_name: string;
  config_path: string;
  stopped_services: string[];
  skipped_services: string[];
}

export interface UserEnvSnapshot {
  vars: Record<string, string>;
  managed_paths: string[];
  os_user_path: string[];
}

export interface UpdateAsset {
  name: string;
  url: string;
  size_bytes: number | null;
  sha256: string | null;
}

export interface UpdateInfo {
  current_version: string;
  latest_version: string | null;
  update_available: boolean;
  release_url: string;
  published_at: string | null;
  notes: string | null;
  has_published_release: boolean;
  download_asset: UpdateAsset | null;
}

export interface ServiceConfigFile {
  service_id: string;
  path: string | null;
  supported: boolean;
  content: string;
}

export interface UpgradeReport {
  installed: InstalledVersion;
  removed_versions: string[];
  skipped_major_db: boolean;
  data_preserved: boolean;
}

export interface SqlConnection {
  host: string;
  port: number;
  user: string;
  password: string;
}

export interface DatabaseEntry {
  name: string;
  size: string | null;
  is_system: boolean;
}

export interface QueryResult {
  columns: string[];
  rows: string[][];
  raw: string;
}

export interface RedisConnection {
  host: string;
  port: number;
  password: string;
  db: number;
}

export interface RedisServerInfo {
  version: string | null;
  used_memory_human: string | null;
  connected_clients: string | null;
  db_size: number;
}

export interface RedisKeySummary {
  key: string;
  key_type: string;
  ttl: number;
}

export interface RedisKeyDetail {
  key: string;
  key_type: string;
  ttl: number;
  value: unknown;
}
