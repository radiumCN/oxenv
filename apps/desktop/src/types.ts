export type ServiceCategory =
  | "runtime"
  | "web_server"
  | "database"
  | "cache"
  | "tool";

export type ServiceStatus =
  | "running"
  | "stopped"
  | "installed"
  | "not_installed";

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
  port: number | null;
  port_active: boolean;
  managed_pid: number | null;
  status: ServiceStatus;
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
  project_count: number;
}

export interface PortStatus {
  port: number;
  service_id: string | null;
  service_name: string | null;
  listening: boolean;
}

export interface ProjectRecord {
  id: string;
  name: string;
  path: string;
  domain: string | null;
  tls: boolean;
  created_at: string;
}
