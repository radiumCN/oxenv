import { invoke } from "@tauri-apps/api/core";
import type {
  DetectedService,
  HostSummary,
  PortStatus,
  ProjectRecord,
} from "../types";

const isTauriRuntime = () =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

const previewSummary: HostSummary = {
  os: "Browser Preview Mode",
  arch: "x86_64",
  hostname: "localhost",
  total_memory_mb: 16384,
  used_memory_mb: 6144,
  cpu_count: 8,
  oxenv_home: "~/.local/share/oxenv",
  installed_count: 5,
  running_count: 2,
  project_count: 1,
};

const previewServices: DetectedService[] = [
  {
    id: "rust",
    name: "Rust",
    category: "runtime",
    description: "Systems programming toolchain (rustc)",
    homepage: "https://www.rust-lang.org",
    is_daemon: false,
    installed: true,
    binary_path: "/usr/bin/rustc",
    version: "rustc 1.85.0",
    port: null,
    port_active: false,
    managed_pid: null,
    status: "installed",
  },
  {
    id: "node",
    name: "Node.js",
    category: "runtime",
    description: "JavaScript runtime built on V8",
    homepage: "https://nodejs.org",
    is_daemon: false,
    installed: true,
    binary_path: "/usr/bin/node",
    version: "v22.14.0",
    port: null,
    port_active: false,
    managed_pid: null,
    status: "installed",
  },
  {
    id: "caddy",
    name: "Caddy",
    category: "web_server",
    description: "Modern web server with automatic HTTPS",
    homepage: "https://caddyserver.com",
    is_daemon: true,
    installed: true,
    binary_path: "/usr/bin/caddy",
    version: "v2.9.1",
    port: 8080,
    port_active: true,
    managed_pid: null,
    status: "running",
  },
  {
    id: "postgres",
    name: "PostgreSQL",
    category: "database",
    description: "Advanced open-source relational database",
    homepage: "https://www.postgresql.org",
    is_daemon: true,
    installed: true,
    binary_path: "/usr/bin/postgres",
    version: "postgres 17.2",
    port: 5432,
    port_active: true,
    managed_pid: null,
    status: "running",
  },
  {
    id: "redis",
    name: "Redis",
    category: "cache",
    description: "In-memory data structure store",
    homepage: "https://redis.io",
    is_daemon: true,
    installed: true,
    binary_path: "/usr/bin/redis-server",
    version: "Redis server v7.4",
    port: 6379,
    port_active: false,
    managed_pid: null,
    status: "stopped",
  },
];

const previewPorts: PortStatus[] = [
  { port: 80, service_id: "nginx", service_name: "Nginx", listening: false },
  { port: 8080, service_id: "caddy", service_name: "Caddy", listening: true },
  {
    port: 5432,
    service_id: "postgres",
    service_name: "PostgreSQL",
    listening: true,
  },
  { port: 3306, service_id: "mysql", service_name: "MySQL", listening: false },
  { port: 6379, service_id: "redis", service_name: "Redis", listening: false },
];

const previewProjects: ProjectRecord[] = [
  {
    id: "demo",
    name: "example-api",
    path: "~/Workspace/example-api",
    domain: "example-api.test",
    tls: true,
    created_at: new Date().toISOString(),
  },
];

export const api = {
  isDesktop: isTauriRuntime,

  async getHostSummary(): Promise<HostSummary> {
    if (!isTauriRuntime()) return previewSummary;
    return invoke<HostSummary>("get_host_summary");
  },

  async listServices(): Promise<DetectedService[]> {
    if (!isTauriRuntime()) return previewServices;
    return invoke<DetectedService[]>("list_services");
  },

  async listPorts(): Promise<PortStatus[]> {
    if (!isTauriRuntime()) return previewPorts;
    return invoke<PortStatus[]>("list_ports");
  },

  async listProjects(): Promise<ProjectRecord[]> {
    if (!isTauriRuntime()) return previewProjects;
    return invoke<ProjectRecord[]>("list_projects");
  },

  async initProject(path: string, name?: string): Promise<ProjectRecord> {
    if (!isTauriRuntime()) {
      return {
        id: crypto.randomUUID(),
        name: name || "new-project",
        path,
        domain: `${(name || "new-project").toLowerCase()}.test`,
        tls: true,
        created_at: new Date().toISOString(),
      };
    }
    return invoke<ProjectRecord>("init_project", { path, name });
  },

  async startService(serviceId: string): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("start_service", { serviceId });
  },

  async stopService(serviceId: string): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("stop_service", { serviceId });
  },

  async getServiceLogs(serviceId: string, lines = 80): Promise<string[]> {
    if (!isTauriRuntime()) {
      return [`[preview] Logs for ${serviceId} will appear here in desktop mode.`];
    }
    return invoke<string[]>("get_service_logs", { serviceId, lines });
  },
};
