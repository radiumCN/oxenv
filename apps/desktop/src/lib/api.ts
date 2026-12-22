import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type {
  AvailableRelease,
  DetectedService,
  HostSummary,
  InstalledVersion,
  InstallProgress,
  PortStatus,
  ProjectRecord,
  ResolvedEnv,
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
  managed_running_count: 1,
  project_count: 1,
  installed_version_count: 2,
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
    default_version: null,
    installed_versions: [],
    port: null,
    port_active: false,
    managed_pid: null,
    owner_pid: null,
    owner_process: null,
    origin: "none",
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
    default_version: "22.14.0",
    installed_versions: ["22.14.0", "20.11.0"],
    port: null,
    port_active: false,
    managed_pid: null,
    owner_pid: null,
    owner_process: null,
    origin: "none",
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
    default_version: null,
    installed_versions: [],
    port: 8080,
    port_active: true,
    managed_pid: 4102,
    owner_pid: 4102,
    owner_process: "caddy",
    origin: "managed",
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
    default_version: null,
    installed_versions: [],
    port: 5432,
    port_active: true,
    managed_pid: null,
    owner_pid: 912,
    owner_process: "postgres",
    origin: "external",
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
    default_version: null,
    installed_versions: [],
    port: 6379,
    port_active: false,
    managed_pid: null,
    owner_pid: null,
    owner_process: null,
    origin: "none",
    status: "stopped",
  },
];

const previewPorts: PortStatus[] = [
  {
    port: 80,
    service_id: "nginx",
    service_name: "Nginx",
    listening: false,
    pid: null,
    process_name: null,
    origin: "none",
  },
  {
    port: 8080,
    service_id: "caddy",
    service_name: "Caddy",
    listening: true,
    pid: 4102,
    process_name: "caddy",
    origin: "managed",
  },
  {
    port: 5432,
    service_id: "postgres",
    service_name: "PostgreSQL",
    listening: true,
    pid: 912,
    process_name: "postgres",
    origin: "external",
  },
  {
    port: 3306,
    service_id: "mysql",
    service_name: "MySQL",
    listening: false,
    pid: null,
    process_name: null,
    origin: "none",
  },
  {
    port: 6379,
    service_id: "redis",
    service_name: "Redis",
    listening: false,
    pid: null,
    process_name: null,
    origin: "none",
  },
];

const previewVersions: InstalledVersion[] = [
  {
    service_id: "node",
    version: "22.14.0",
    path: "~/.local/share/oxenv/apps/node/22.14.0",
    bin_dir: "~/.local/share/oxenv/apps/node/22.14.0/bin",
    is_default: true,
  },
  {
    service_id: "node",
    version: "20.11.0",
    path: "~/.local/share/oxenv/apps/node/20.11.0",
    bin_dir: "~/.local/share/oxenv/apps/node/20.11.0/bin",
    is_default: false,
  },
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

  async listVersions(serviceId?: string): Promise<InstalledVersion[]> {
    if (!isTauriRuntime()) return previewVersions;
    return invoke<InstalledVersion[]>("list_versions", { serviceId });
  },

  async listAvailableVersions(
    serviceId?: string,
    ltsOnly = false,
    limit = 12
  ): Promise<AvailableRelease[]> {
    if (!isTauriRuntime()) {
      return [
        {
          service_id: serviceId || "node",
          version: "22.14.0",
          lts: true,
          released_at: "2026-02-11",
          platform: "windows-x86_64",
          installed: true,
        },
        {
          service_id: serviceId || "node",
          version: "24.0.0",
          lts: false,
          released_at: "2026-05-06",
          platform: "windows-x86_64",
          installed: false,
        },
      ];
    }
    return invoke<AvailableRelease[]>("list_available_versions", {
      serviceId,
      ltsOnly,
      limit,
    });
  },

  async installVersion(
    serviceId: string,
    version: string
  ): Promise<InstalledVersion> {
    if (!isTauriRuntime()) {
      return {
        service_id: serviceId,
        version,
        path: `~/.local/share/oxenv/apps/${serviceId}/${version}`,
        bin_dir: `~/.local/share/oxenv/apps/${serviceId}/${version}/bin`,
        is_default: false,
      };
    }
    return invoke<InstalledVersion>("install_version", { serviceId, version });
  },

  async uninstallVersion(serviceId: string, version: string): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("uninstall_version", { serviceId, version });
  },

  async onInstallProgress(
    cb: (progress: InstallProgress) => void
  ): Promise<() => void> {
    if (!isTauriRuntime()) return () => {};
    return listen<InstallProgress>("oxenv://install-progress", (event) => {
      cb(event.payload);
    });
  },

  async useVersion(serviceId: string, version: string): Promise<InstalledVersion> {
    if (!isTauriRuntime()) {
      return {
        service_id: serviceId,
        version,
        path: `~/.local/share/oxenv/apps/${serviceId}/${version}`,
        bin_dir: `~/.local/share/oxenv/apps/${serviceId}/${version}/bin`,
        is_default: true,
      };
    }
    return invoke<InstalledVersion>("use_version", { serviceId, version });
  },

  async resolveCurrentEnv(path?: string): Promise<ResolvedEnv> {
    if (!isTauriRuntime()) {
      return {
        project_name: "example-api",
        project_root: "~/Workspace/example-api",
        config_path: "~/Workspace/example-api/.oxenv.toml",
        prepend_paths: ["~/.local/share/oxenv/apps/node/22.14.0/bin"],
        resolved_runtimes: [
          {
            service_id: "node",
            requested: "22",
            resolved_version: "22.14.0",
            bin_dir: "~/.local/share/oxenv/apps/node/22.14.0/bin",
            source: "project",
          },
        ],
        missing_runtimes: {},
        env_vars: { APP_ENV: "development" },
      };
    }
    return invoke<ResolvedEnv>("resolve_current_env", { path });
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

  async restartService(serviceId: string): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("restart_service", { serviceId });
  },

  async getServiceLogs(serviceId: string, lines = 80): Promise<string[]> {
    if (!isTauriRuntime()) {
      return [`[preview] Logs for ${serviceId} will appear here in desktop mode.`];
    }
    return invoke<string[]>("get_service_logs", { serviceId, lines });
  },
};
