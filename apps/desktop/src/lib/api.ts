import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  disable as autostartDisable,
  enable as autostartEnable,
  isEnabled as autostartIsEnabled,
} from "@tauri-apps/plugin-autostart";
import type {
  AvailableRelease,
  BatchServiceReport,
  BrewServiceStatus,
  DatabaseEntry,
  DetectedService,
  HostSummary,
  InstalledVersion,
  InstallProgress,
  OxEnvSettings,
  PortStatus,
  ProjectDownReport,
  ProjectRecord,
  ProjectUpReport,
  ProxyEngine,
  ProxySyncResult,
  QueryResult,
  RedisConnection,
  RedisKeyDetail,
  RedisKeySummary,
  RedisServerInfo,
  ResolvedEnv,
  ServiceConfigFile,
  SiteRecord,
  SqlConnection,
  UpdateAsset,
  UpdateInfo,
  UpgradeReport,
  UserEnvSnapshot,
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

const makePreviewSvc = (
  id: string,
  name: string,
  category: DetectedService["category"],
  description: string,
  is_daemon: boolean,
  port: number | null,
  installed: boolean,
  version: string | null,
  status: DetectedService["status"],
  origin: DetectedService["origin"] = "none",
  enabled = false,
  pid: number | null = null
): DetectedService => ({
  id,
  name,
  category,
  description,
  homepage: "",
  is_daemon,
  installed,
  binary_path: installed ? `/usr/bin/${id}` : null,
  version,
  default_version: null,
  installed_versions: [],
  port,
  port_active: status === "running",
  managed_pid: origin === "managed" ? pid : null,
  owner_pid: pid,
  owner_process: pid ? id : null,
  origin,
  status,
  enabled,
});

let previewServicesState: DetectedService[] = [
  makePreviewSvc("node", "Node.js", "runtime", "JavaScript runtime built on V8", false, null, true, "v22.14.0", "installed"),
  makePreviewSvc("bun", "Bun", "runtime", "All-in-one JavaScript runtime & toolkit", false, null, true, "1.3.4", "installed"),
  makePreviewSvc("deno", "Deno", "runtime", "Secure TypeScript and JavaScript runtime", false, null, false, null, "not_installed"),
  makePreviewSvc("rust", "Rust", "runtime", "Systems programming toolchain (rustc)", false, null, true, "rustc 1.85.0", "installed"),
  makePreviewSvc("go", "Go", "runtime", "Go programming language toolchain", false, null, true, "go1.26.12", "installed"),
  makePreviewSvc("python", "Python", "runtime", "Python interpreter and ecosystem", false, null, true, "Python 3.13.1", "installed"),
  makePreviewSvc("php", "PHP", "runtime", "General-purpose web scripting runtime", false, null, false, null, "not_installed"),
  makePreviewSvc("java", "Java", "runtime", "JDK runtime and compiler", false, null, true, "openjdk 21.0.12", "installed"),
  makePreviewSvc("ruby", "Ruby", "runtime", "Dynamic, developer-friendly scripting language", false, null, false, null, "not_installed"),
  makePreviewSvc("flutter", "Flutter", "runtime", "Cross-platform UI toolkit and SDK", false, null, false, null, "not_installed"),
  makePreviewSvc("nginx", "Nginx", "web_server", "High-performance HTTP server and reverse proxy", true, 80, true, "nginx/1.31.11", "stopped", "none", true),
  makePreviewSvc("apache", "Apache", "web_server", "Apache HTTP Server (httpd)", true, 80, false, null, "not_installed"),
  makePreviewSvc("caddy", "Caddy", "web_server", "Modern web server with automatic HTTPS", true, 8080, true, "v2.11.9", "running", "managed", true, 4102),
  makePreviewSvc("tomcat", "Tomcat", "web_server", "Apache Tomcat Java servlet container", true, 8080, false, null, "not_installed"),
  makePreviewSvc("http_server", "HTTP Server", "web_server", "Lightweight local static HTTP file server", true, 8080, false, null, "not_installed"),
  makePreviewSvc("postgres", "PostgreSQL", "database", "Advanced open-source relational database (pgsql)", true, 5432, true, "postgres 18.6", "running", "external", false, 912),
  makePreviewSvc("mysql", "MySQL", "database", "Popular relational database server", true, 3306, true, "mysqld 8.2.0", "stopped", "none", false),
  makePreviewSvc("mariadb", "MariaDB", "database", "Open-source MySQL-compatible relational database", true, 3306, false, null, "not_installed"),
  makePreviewSvc("mongodb", "MongoDB", "database", "Document-oriented NoSQL database", true, 27017, false, null, "not_installed"),
  makePreviewSvc("redis", "Redis", "cache", "In-memory data structure store", true, 6379, true, "Redis v7.4", "stopped", "none", true),
  makePreviewSvc("memcached", "Memcached", "cache", "Distributed memory object caching system", true, 11211, false, null, "not_installed"),
  makePreviewSvc("rabbitmq", "RabbitMQ", "queue", "Reliable AMQP message broker", true, 5672, false, null, "not_installed"),
  makePreviewSvc("mailpit", "Mailpit", "tool", "Local SMTP testing server and web UI", true, 8025, true, "v1.35.1", "stopped", "none", false),
  makePreviewSvc("mkcert", "mkcert", "tool", "Zero-config local trusted TLS certificates", false, null, false, null, "not_installed"),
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

const previewAvailableByService: Record<string, AvailableRelease[]> = {
  node: [
    {
      service_id: "node",
      version: "26.15.1",
      lts: true,
      released_at: "2026-12-17",
      platform: "windows-x86_64",
      installed: false,
    },
    {
      service_id: "node",
      version: "22.14.0",
      lts: true,
      released_at: "2026-02-11",
      platform: "windows-x86_64",
      installed: true,
    },
    {
      service_id: "node",
      version: "24.0.0",
      lts: false,
      released_at: "2026-05-06",
      platform: "windows-x86_64",
      installed: false,
    },
  ],
  go: [
    {
      service_id: "go",
      version: "1.27.5",
      lts: false,
      released_at: null,
      platform: "windows-x86_64",
      installed: false,
    },
    {
      service_id: "go",
      version: "1.26.12",
      lts: false,
      released_at: null,
      platform: "windows-x86_64",
      installed: false,
    },
  ],
  java: [
    {
      service_id: "java",
      version: "21.0.12+7",
      lts: true,
      released_at: "2026-10-20",
      platform: "windows-x86_64",
      installed: false,
    },
    {
      service_id: "java",
      version: "17.0.19+10",
      lts: true,
      released_at: "2026-10-20",
      platform: "windows-x86_64",
      installed: false,
    },
  ],
  flutter: [
    {
      service_id: "flutter",
      version: "3.41.0",
      lts: false,
      released_at: "2026-11-12",
      platform: "windows-x86_64",
      installed: false,
    },
  ],
  bun: [
    {
      service_id: "bun",
      version: "1.3.4",
      lts: false,
      released_at: "2026-11-28",
      platform: "windows-x86_64",
      installed: false,
    },
    {
      service_id: "bun",
      version: "1.3.3",
      lts: false,
      released_at: "2026-11-02",
      platform: "windows-x86_64",
      installed: false,
    },
  ],
  deno: [
    {
      service_id: "deno",
      version: "2.6.2",
      lts: false,
      released_at: "2026-12-08",
      platform: "windows-x86_64",
      installed: false,
    },
    {
      service_id: "deno",
      version: "2.6.1",
      lts: false,
      released_at: "2026-11-20",
      platform: "windows-x86_64",
      installed: false,
    },
  ],
  caddy: [
    {
      service_id: "caddy",
      version: "2.11.9",
      lts: false,
      released_at: "2026-11-05",
      platform: "windows-x86_64",
      installed: false,
    },
    {
      service_id: "caddy",
      version: "2.11.8",
      lts: false,
      released_at: "2026-11-04",
      platform: "windows-x86_64",
      installed: false,
    },
  ],
  mailpit: [
    {
      service_id: "mailpit",
      version: "1.35.1",
      lts: false,
      released_at: "2026-12-13",
      platform: "windows-x86_64",
      installed: false,
    },
    {
      service_id: "mailpit",
      version: "1.35.0",
      lts: false,
      released_at: "2026-12-11",
      platform: "windows-x86_64",
      installed: false,
    },
  ],
  mkcert: [
    {
      service_id: "mkcert",
      version: "1.4.4",
      lts: false,
      released_at: "2022-04-28",
      platform: "windows-x86_64",
      installed: false,
    },
  ],
};

let previewSitesState: SiteRecord[] = [
  {
    id: "demo-site",
    domain: "example-api.test",
    upstream: "http://127.0.0.1:3000",
    engine: "caddy",
    tls: true,
    cert_path: null,
    key_path: null,
    enabled: true,
    created_at: new Date().toISOString(),
  },
];

let previewVersionsState: InstalledVersion[] = [...previewVersions];
let previewManifestUrl: string | null = null;
let previewAutoWriteEnv = true;
let previewUserEnvState: UserEnvSnapshot = {
  vars: {},
  managed_paths: [],
  os_user_path: [],
};

export const api = {
  isDesktop: isTauriRuntime,

  async getBootstrapSnapshot(): Promise<{
    summary: HostSummary;
    services: DetectedService[];
    versions: InstalledVersion[];
    ports: PortStatus[];
    projects: ProjectRecord[];
    current_env: ResolvedEnv;
    sites: SiteRecord[];
    settings: OxEnvSettings;
    user_env: UserEnvSnapshot;
  }> {
    if (!isTauriRuntime()) {
      const [
        summary,
        services,
        versions,
        ports,
        projects,
        current_env,
        sites,
        settings,
        user_env,
      ] = await Promise.all([
        api.getHostSummary(),
        api.listServices(),
        api.listVersions(),
        api.listPorts(),
        api.listProjects(),
        api.resolveCurrentEnv(),
        api.listSites(),
        api.getSettings(),
        api.getUserEnv(),
      ]);
      return {
        summary,
        services,
        versions,
        ports,
        projects,
        current_env,
        sites,
        settings,
        user_env,
      };
    }
    return invoke("get_bootstrap_snapshot");
  },

  async getHostSummary(): Promise<HostSummary> {
    if (!isTauriRuntime()) {
      return {
        ...previewSummary,
        installed_count: previewServicesState.filter((s) => s.installed).length,
        running_count: previewServicesState.filter((s) => s.status === "running").length,
        managed_running_count: previewServicesState.filter((s) => s.origin === "managed").length,
        installed_version_count: previewVersionsState.length,
      };
    }
    return invoke<HostSummary>("get_host_summary");
  },

  async listServices(): Promise<DetectedService[]> {
    if (!isTauriRuntime()) return previewServicesState.map((s) => ({ ...s }));
    return invoke<DetectedService[]>("list_services");
  },

  async listPorts(): Promise<PortStatus[]> {
    if (!isTauriRuntime()) return previewPorts;
    return invoke<PortStatus[]>("list_ports");
  },

  async listVersions(serviceId?: string): Promise<InstalledVersion[]> {
    if (!isTauriRuntime()) {
      return serviceId
        ? previewVersionsState.filter((v) => v.service_id === serviceId)
        : [...previewVersionsState];
    }
    return invoke<InstalledVersion[]>("list_versions", { serviceId });
  },

  async listSupportedReleaseServices(useCache = true): Promise<string[]> {
    if (!isTauriRuntime()) {
      return Object.keys(previewAvailableByService);
    }
    return invoke<string[]>("list_supported_release_services", { useCache });
  },

  async listAvailableVersions(
    serviceId?: string,
    ltsOnly = false,
    limit = 12,
    useCache = true
  ): Promise<AvailableRelease[]> {
    if (!isTauriRuntime()) {
      const key = serviceId || "node";
      const rows = (previewAvailableByService[key] ?? [])
        .filter((r) => !ltsOnly || r.lts)
        .slice(0, limit)
        .map((r) => ({
          ...r,
          installed: previewVersionsState.some(
            (v) => v.service_id === r.service_id && v.version === r.version
          ),
        }));
      return rows;
    }
    return invoke<AvailableRelease[]>("list_available_versions", {
      serviceId,
      ltsOnly,
      limit,
      useCache,
    });
  },

  async installVersion(
    serviceId: string,
    version: string,
    autoEnv?: boolean
  ): Promise<InstalledVersion> {
    if (!isTauriRuntime()) {
      const created: InstalledVersion = {
        service_id: serviceId,
        version,
        path: `~/.local/share/oxenv/apps/${serviceId}/${version}`,
        bin_dir: `~/.local/share/oxenv/apps/${serviceId}/${version}/bin`,
        is_default: !previewVersionsState.some((v) => v.service_id === serviceId),
      };
      previewVersionsState = [created, ...previewVersionsState];
      if (autoEnv ?? previewAutoWriteEnv) {
        if (!previewUserEnvState.managed_paths.includes(created.bin_dir)) {
          previewUserEnvState = {
            ...previewUserEnvState,
            managed_paths: [created.bin_dir, ...previewUserEnvState.managed_paths],
          };
        }
      }
      return created;
    }
    return invoke<InstalledVersion>("install_version", {
      serviceId,
      version,
      autoEnv,
    });
  },

  async getBrewServiceStatus(serviceId: string): Promise<BrewServiceStatus> {
    if (!isTauriRuntime()) {
      return {
        available: false,
        formula: null,
        installed_version: null,
        latest_version: null,
        outdated: false,
      };
    }
    return invoke<BrewServiceStatus>("get_brew_service_status", {
      serviceId,
    });
  },

  async brewInstallOrUpgrade(
    serviceId: string,
    action: "install" | "upgrade",
    targetVersion?: string | null
  ): Promise<string> {
    if (!isTauriRuntime()) {
      throw new Error("Homebrew is only available in the macOS desktop app.");
    }
    return invoke<string>("brew_install_or_upgrade", {
      serviceId,
      action,
      targetVersion: targetVersion ?? null,
    });
  },

  async upgradeVersion(
    serviceId: string,
    version: string,
    autoEnv?: boolean,
    removeOld = false
  ): Promise<UpgradeReport> {
    if (!isTauriRuntime()) {
      const installed = await api.installVersion(serviceId, version, autoEnv);
      await api.useVersion(serviceId, installed.version);
      return {
        installed,
        removed_versions: [],
        skipped_major_db: false,
        data_preserved: true,
      };
    }
    return invoke<UpgradeReport>("upgrade_version", {
      serviceId,
      version,
      autoEnv,
      removeOld,
    });
  },

  async uninstallVersion(serviceId: string, version: string): Promise<void> {
    if (!isTauriRuntime()) {
      previewVersionsState = previewVersionsState.filter(
        (v) => !(v.service_id === serviceId && v.version === version)
      );
      return;
    }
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
      previewVersionsState = previewVersionsState.map((v) =>
        v.service_id === serviceId
          ? { ...v, is_default: v.version === version }
          : v
      );
      return (
        previewVersionsState.find(
          (v) => v.service_id === serviceId && v.version === version
        ) ?? {
          service_id: serviceId,
          version,
          path: `~/.local/share/oxenv/apps/${serviceId}/${version}`,
          bin_dir: `~/.local/share/oxenv/apps/${serviceId}/${version}/bin`,
          is_default: true,
        }
      );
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
    if (!isTauriRuntime()) {
      previewServicesState = previewServicesState.map((s) => {
        if (s.id !== serviceId || !s.installed || !s.is_daemon) return s;
        const pid = Math.floor(10000 + Math.random() * 50000);
        return {
          ...s,
          status: "running",
          origin: "managed",
          port_active: true,
          managed_pid: pid,
          owner_pid: pid,
          owner_process: s.id,
        };
      });
      return;
    }
    await invoke("start_service", { serviceId });
  },

  async stopService(serviceId: string): Promise<void> {
    if (!isTauriRuntime()) {
      previewServicesState = previewServicesState.map((s) =>
        s.id === serviceId && s.origin === "managed"
          ? {
              ...s,
              status: "stopped",
              origin: "none",
              port_active: false,
              managed_pid: null,
              owner_pid: null,
              owner_process: null,
            }
          : s
      );
      return;
    }
    await invoke("stop_service", { serviceId });
  },

  async restartService(serviceId: string): Promise<void> {
    if (!isTauriRuntime()) {
      await api.stopService(serviceId);
      await api.startService(serviceId);
      return;
    }
    await invoke("restart_service", { serviceId });
  },

  async setServiceEnabled(serviceId: string, enabled: boolean): Promise<string[]> {
    if (!isTauriRuntime()) {
      previewServicesState = previewServicesState.map((s) =>
        s.id === serviceId ? { ...s, enabled } : s
      );
      return previewServicesState.filter((s) => s.enabled).map((s) => s.id);
    }
    return invoke<string[]>("set_service_enabled", { serviceId, enabled });
  },

  async startEnabledServices(): Promise<BatchServiceReport> {
    if (!isTauriRuntime()) {
      const hasMarked = previewServicesState.some((s) => s.is_daemon && s.enabled);
      const affected: string[] = [];
      const skipped: string[] = [];
      for (const s of previewServicesState) {
        if (!s.is_daemon) continue;
        if (hasMarked && !s.enabled) continue;
        if (!s.installed) {
          skipped.push(`${s.id} (not installed)`);
          continue;
        }
        if (s.status === "running") {
          skipped.push(`${s.id} (already running)`);
          continue;
        }
        await api.startService(s.id);
        affected.push(s.id);
      }
      return { affected, skipped };
    }
    return invoke<BatchServiceReport>("start_enabled_services");
  },

  async stopAllManaged(): Promise<BatchServiceReport> {
    if (!isTauriRuntime()) {
      const affected = previewServicesState
        .filter((s) => s.origin === "managed")
        .map((s) => s.id);
      for (const id of affected) {
        await api.stopService(id);
      }
      return { affected, skipped: [] };
    }
    return invoke<BatchServiceReport>("stop_all_managed");
  },

  async getServiceLogs(serviceId: string, lines = 80): Promise<string[]> {
    if (!isTauriRuntime()) {
      return [`[preview] Logs for ${serviceId} will appear here in desktop mode.`];
    }
    return invoke<string[]>("get_service_logs", { serviceId, lines });
  },

  async startLogStream(serviceId: string, lines = 120): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("start_log_stream", { serviceId, lines });
  },

  async stopLogStream(): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("stop_log_stream");
  },

  async onLogLines(
    cb: (payload: { service_id: string; lines: string[] }) => void
  ): Promise<() => void> {
    if (!isTauriRuntime()) return () => {};
    return listen<{ service_id: string; lines: string[] }>(
      "oxenv://log-lines",
      (event) => {
        cb(event.payload);
      }
    );
  },

  async listSites(): Promise<SiteRecord[]> {
    if (!isTauriRuntime()) return [...previewSitesState];
    return invoke<SiteRecord[]>("list_sites");
  },

  async addSite(
    domain: string,
    upstream: string,
    engine: ProxyEngine,
    tls: boolean
  ): Promise<SiteRecord> {
    if (!isTauriRuntime()) {
      const created: SiteRecord = {
        id: crypto.randomUUID(),
        domain,
        upstream,
        engine,
        tls,
        cert_path: null,
        key_path: null,
        enabled: true,
        created_at: new Date().toISOString(),
      };
      previewSitesState = [...previewSitesState, created];
      return created;
    }
    return invoke<SiteRecord>("add_site", { domain, upstream, engine, tls });
  },

  async removeSite(idOrDomain: string): Promise<void> {
    if (!isTauriRuntime()) {
      previewSitesState = previewSitesState.filter(
        (s) => s.id !== idOrDomain && s.domain !== idOrDomain
      );
      return;
    }
    await invoke("remove_site", { idOrDomain });
  },

  async toggleSite(idOrDomain: string, enabled: boolean): Promise<void> {
    if (!isTauriRuntime()) {
      previewSitesState = previewSitesState.map((s) =>
        s.id === idOrDomain || s.domain === idOrDomain ? { ...s, enabled } : s
      );
      return;
    }
    await invoke("toggle_site", { idOrDomain, enabled });
  },

  async issueSiteCert(idOrDomain: string): Promise<SiteRecord> {
    if (!isTauriRuntime()) {
      throw new Error("Certificate issuance requires native desktop mode with mkcert.");
    }
    return invoke<SiteRecord>("issue_site_cert", { idOrDomain });
  },

  async syncProxyConfigs(): Promise<ProxySyncResult> {
    if (!isTauriRuntime()) {
      return {
        caddyfile_path: "~/.local/share/oxenv/config/caddy/Caddyfile",
        nginx_conf_path: "~/.local/share/oxenv/config/nginx/oxenv.conf",
        caddy_site_count: 1,
        nginx_site_count: 0,
        caddyfile_preview: "example-api.test {\n  tls internal\n  reverse_proxy http://127.0.0.1:3000\n}\n",
        nginx_preview: "# No enabled Nginx sites configured.\n",
      };
    }
    return invoke<ProxySyncResult>("sync_proxy_configs");
  },

  async previewHosts(): Promise<string> {
    if (!isTauriRuntime()) {
      return "# BEGIN OXENV MANAGED\n127.0.0.1 example-api.test\n# END OXENV MANAGED\n";
    }
    return invoke<string>("preview_hosts");
  },

  async syncSystemHostsElevated(): Promise<{
    path: string;
    domains: string[];
    elevated: boolean;
  }> {
    if (!isTauriRuntime()) {
      return {
        path: "/etc/hosts",
        domains: previewSitesState.filter((s) => s.enabled).map((s) => s.domain),
        elevated: false,
      };
    }
    return invoke("sync_system_hosts_elevated");
  },

  async installLocalCaElevated(): Promise<string> {
    if (!isTauriRuntime()) {
      return "[preview] mkcert root CA installed";
    }
    return invoke<string>("install_local_ca_elevated");
  },

  async clearServiceLogs(serviceId: string): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("clear_service_logs", { serviceId });
  },

  async getSettings(): Promise<OxEnvSettings> {
    if (!isTauriRuntime()) {
      return {
        oxenv_home: "~/.local/share/oxenv",
        manifest_url: previewManifestUrl,
        auto_write_env: previewAutoWriteEnv,
      };
    }
    return invoke<OxEnvSettings>("get_settings");
  },

  async setManifestUrl(url: string | null): Promise<OxEnvSettings> {
    if (!isTauriRuntime()) {
      previewManifestUrl = url;
      return {
        oxenv_home: "~/.local/share/oxenv",
        manifest_url: url,
        auto_write_env: previewAutoWriteEnv,
      };
    }
    return invoke<OxEnvSettings>("set_manifest_url", { url });
  },

  async setAutoWriteEnv(enabled: boolean): Promise<OxEnvSettings> {
    if (!isTauriRuntime()) {
      previewAutoWriteEnv = enabled;
      return {
        oxenv_home: "~/.local/share/oxenv",
        manifest_url: previewManifestUrl,
        auto_write_env: enabled,
      };
    }
    return invoke<OxEnvSettings>("set_auto_write_env", { enabled });
  },

  async cleanCache(): Promise<number> {
    if (!isTauriRuntime()) return 0;
    return invoke<number>("clean_cache");
  },

  async removeProject(idOrName: string): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("remove_project", { idOrName });
  },

  async projectUp(path: string): Promise<ProjectUpReport> {
    if (!isTauriRuntime()) {
      return {
        project_name: "preview",
        config_path: `${path}/.oxenv.toml`,
        started_services: [],
        already_running: [],
        skipped_services: [],
        registered_site: null,
      };
    }
    return invoke<ProjectUpReport>("project_up", { path });
  },

  async projectDown(path: string): Promise<ProjectDownReport> {
    if (!isTauriRuntime()) {
      return {
        project_name: "preview",
        config_path: `${path}/.oxenv.toml`,
        stopped_services: [],
        skipped_services: [],
      };
    }
    return invoke<ProjectDownReport>("project_down", { path });
  },

  async getUserEnv(): Promise<UserEnvSnapshot> {
    if (!isTauriRuntime()) {
      return {
        vars: { ...previewUserEnvState.vars },
        managed_paths: [...previewUserEnvState.managed_paths],
        os_user_path: [...previewUserEnvState.os_user_path],
      };
    }
    return invoke<UserEnvSnapshot>("get_user_env");
  },

  async setUserEnvVar(key: string, value: string): Promise<UserEnvSnapshot> {
    if (!isTauriRuntime()) {
      previewUserEnvState = {
        ...previewUserEnvState,
        vars: { ...previewUserEnvState.vars, [key]: value },
      };
      return api.getUserEnv();
    }
    return invoke<UserEnvSnapshot>("set_user_env_var", { key, value });
  },

  async removeUserEnvVar(key: string): Promise<UserEnvSnapshot> {
    if (!isTauriRuntime()) {
      const next = { ...previewUserEnvState.vars };
      delete next[key];
      previewUserEnvState = { ...previewUserEnvState, vars: next };
      return api.getUserEnv();
    }
    return invoke<UserEnvSnapshot>("remove_user_env_var", { key });
  },

  async addUserPath(dir: string): Promise<UserEnvSnapshot> {
    if (!isTauriRuntime()) {
      if (!previewUserEnvState.managed_paths.includes(dir)) {
        previewUserEnvState = {
          ...previewUserEnvState,
          managed_paths: [dir, ...previewUserEnvState.managed_paths],
        };
      }
      return api.getUserEnv();
    }
    return invoke<UserEnvSnapshot>("add_user_path", { dir });
  },

  async removeUserPath(dir: string): Promise<UserEnvSnapshot> {
    if (!isTauriRuntime()) {
      previewUserEnvState = {
        ...previewUserEnvState,
        managed_paths: previewUserEnvState.managed_paths.filter((p) => p !== dir),
      };
      return api.getUserEnv();
    }
    return invoke<UserEnvSnapshot>("remove_user_path", { dir });
  },

  async openLogsDir(): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("open_logs_dir");
  },

  async readServiceConfig(serviceId: string): Promise<ServiceConfigFile> {
    if (!isTauriRuntime()) {
      const supported = ["nginx", "caddy", "redis", "mysql", "mariadb", "mongodb"].includes(
        serviceId
      );
      return {
        service_id: serviceId,
        path: supported ? `~/.oxenv/config/${serviceId}/conf` : null,
        supported,
        content: supported
          ? `# Preview ${serviceId} config\n# Edit and click Save in desktop mode.\n`
          : "",
      };
    }
    return invoke<ServiceConfigFile>("read_service_config", { serviceId });
  },

  async saveServiceConfig(
    serviceId: string,
    content: string
  ): Promise<ServiceConfigFile> {
    if (!isTauriRuntime()) {
      return {
        service_id: serviceId,
        path: `~/.oxenv/config/${serviceId}/conf`,
        supported: true,
        content,
      };
    }
    return invoke<ServiceConfigFile>("save_service_config", {
      serviceId,
      content,
    });
  },

  async resetServiceConfig(serviceId: string): Promise<ServiceConfigFile> {
    if (!isTauriRuntime()) {
      return api.readServiceConfig(serviceId);
    }
    return invoke<ServiceConfigFile>("reset_service_config", { serviceId });
  },

  async openServiceDir(
    serviceId: string,
    kind: "config" | "data"
  ): Promise<string> {
    if (!isTauriRuntime()) return `~/.oxenv/${kind}/${serviceId}`;
    return invoke<string>("open_service_dir", { serviceId, kind });
  },

  async initPostgresDb(username?: string, password?: string): Promise<string> {
    if (!isTauriRuntime()) return "~/.oxenv/data/postgres/default";
    return invoke<string>("init_postgres_db", {
      username: username ?? null,
      password: password ?? null,
    });
  },

  async initMysqlDb(serviceId: string, rootPassword: string): Promise<string> {
    if (!isTauriRuntime()) return `~/.oxenv/data/${serviceId}/default`;
    return invoke<string>("init_mysql_db", { serviceId, rootPassword });
  },

  async dbListDatabases(
    serviceId: string,
    conn: SqlConnection
  ): Promise<DatabaseEntry[]> {
    if (!isTauriRuntime()) return [];
    return invoke<DatabaseEntry[]>("db_list_databases", { serviceId, conn });
  },

  async dbCreateDatabase(
    serviceId: string,
    conn: SqlConnection,
    dbName: string
  ): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("db_create_database", { serviceId, conn, dbName });
  },

  async dbDropDatabase(
    serviceId: string,
    conn: SqlConnection,
    dbName: string
  ): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("db_drop_database", { serviceId, conn, dbName });
  },

  async dbQuery(
    serviceId: string,
    conn: SqlConnection,
    database: string | null,
    sql: string
  ): Promise<QueryResult> {
    if (!isTauriRuntime()) return { columns: [], rows: [], raw: "" };
    return invoke<QueryResult>("db_query", { serviceId, conn, database, sql });
  },

  async dbChangePassword(
    serviceId: string,
    conn: SqlConnection,
    targetUser: string,
    newPassword: string
  ): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("db_change_password", {
      serviceId,
      conn,
      targetUser,
      newPassword,
    });
  },

  async redisInfo(conn: RedisConnection): Promise<RedisServerInfo> {
    if (!isTauriRuntime()) {
      return {
        version: "preview",
        used_memory_human: "0B",
        connected_clients: "0",
        db_size: 0,
      };
    }
    return invoke<RedisServerInfo>("redis_info", { conn });
  },

  async redisScan(
    conn: RedisConnection,
    pattern: string,
    limit = 100
  ): Promise<RedisKeySummary[]> {
    if (!isTauriRuntime()) return [];
    return invoke<RedisKeySummary[]>("redis_scan", { conn, pattern, limit });
  },

  async redisGet(conn: RedisConnection, key: string): Promise<RedisKeyDetail> {
    if (!isTauriRuntime()) {
      return { key, key_type: "string", ttl: -1, value: "" };
    }
    return invoke<RedisKeyDetail>("redis_get", { conn, key });
  },

  async redisSet(
    conn: RedisConnection,
    key: string,
    value: string,
    ttlSeconds: number | null
  ): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("redis_set", { conn, key, value, ttlSeconds });
  },

  async redisDel(conn: RedisConnection, key: string): Promise<boolean> {
    if (!isTauriRuntime()) return true;
    return invoke<boolean>("redis_del", { conn, key });
  },

  async redisExec(conn: RedisConnection, command: string): Promise<string> {
    if (!isTauriRuntime()) return "";
    return invoke<string>("redis_exec", { conn, command });
  },

  async killPortProcess(pid: number): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("kill_port_process", { pid });
  },

  async setTrayLocale(locale: "en" | "zh"): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("set_tray_locale", { locale });
  },

  async revealPath(path: string): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("reveal_path", { path });
  },

  async openSystemAppsSettings(): Promise<void> {
    if (!isTauriRuntime()) return;
    await invoke("open_system_apps_settings");
  },

  async openExternalUrl(url: string): Promise<void> {
    if (!isTauriRuntime()) {
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    await invoke("open_external_url", { url });
  },

  async pickDirectory(): Promise<string | null> {
    if (!isTauriRuntime()) return null;
    return invoke<string | null>("pick_directory");
  },

  async exportConfigBackup(): Promise<string> {
    if (!isTauriRuntime()) {
      return JSON.stringify(
        {
          schema_version: 1,
          auto_write_env: true,
          enabled_services: [],
          sites: previewSitesState,
          projects: previewProjects,
          user_env: previewUserEnvState.vars,
          user_path_entries: previewUserEnvState.managed_paths,
        },
        null,
        2
      );
    }
    return invoke<string>("export_config_backup");
  },

  async importConfigBackup(raw: string): Promise<void> {
    if (!isTauriRuntime()) {
      JSON.parse(raw);
      return;
    }
    await invoke("import_config_backup", { raw });
  },

  async getAutostartEnabled(): Promise<boolean> {
    if (!isTauriRuntime()) return false;
    return autostartIsEnabled();
  },

  async setAutostartEnabled(enabled: boolean): Promise<boolean> {
    if (!isTauriRuntime()) return enabled;
    if (enabled) {
      await autostartEnable();
    } else {
      await autostartDisable();
    }
    return autostartIsEnabled();
  },

  async checkForUpdate(): Promise<UpdateInfo> {
    if (!isTauriRuntime()) {
      return {
        current_version: "0.1.0",
        latest_version: null,
        update_available: false,
        release_url: "https://github.com/radiumCN/oxenv/releases",
        published_at: null,
        notes: null,
        has_published_release: false,
        download_asset: null,
      };
    }
    return invoke<UpdateInfo>("check_for_update");
  },

  async downloadAndLaunchUpdate(
    asset: UpdateAsset,
    launch = true
  ): Promise<string> {
    if (!isTauriRuntime()) {
      window.open(asset.url, "_blank", "noopener,noreferrer");
      return asset.name;
    }
    return invoke<string>("download_and_launch_update", { asset, launch });
  },

  async onUpdateProgress(
    cb: (progress: InstallProgress) => void
  ): Promise<() => void> {
    if (!isTauriRuntime()) return () => {};
    return listen<InstallProgress>("oxenv://update-progress", (event) => {
      cb(event.payload);
    });
  },
};
