import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Box,
  FolderKanban,
  Gauge,
  Network,
  Play,
  RefreshCw,
  ScrollText,
  Square,
  Terminal,
} from "lucide-react";
import { api } from "./lib/api";
import type {
  DetectedService,
  HostSummary,
  PortStatus,
  ProjectRecord,
  ServiceCategory,
  ServiceStatus,
} from "./types";

type Tab = "overview" | "services" | "projects" | "ports" | "logs";

const CATEGORY_LABELS: Record<ServiceCategory | "all", string> = {
  all: "All",
  runtime: "Runtimes",
  web_server: "Web Servers",
  database: "Databases",
  cache: "Cache",
  tool: "Tools",
};

function StatusBadge({ status }: { status: ServiceStatus }) {
  const styles: Record<ServiceStatus, string> = {
    running: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    stopped: "bg-zinc-800 text-zinc-300 border-zinc-700",
    installed: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    not_installed: "bg-zinc-900 text-zinc-500 border-zinc-800",
  };
  const labels: Record<ServiceStatus, string> = {
    running: "Running",
    stopped: "Stopped",
    installed: "Installed",
    not_installed: "Missing",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${styles[status]}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          status === "running"
            ? "bg-emerald-400"
            : status === "installed"
              ? "bg-sky-400"
              : "bg-zinc-500"
        }`}
      />
      {labels[status]}
    </span>
  );
}

export default function App() {
  const [tab, setTab] = useState<Tab>("overview");
  const [category, setCategory] = useState<ServiceCategory | "all">("all");
  const [summary, setSummary] = useState<HostSummary | null>(null);
  const [services, setServices] = useState<DetectedService[]>([]);
  const [ports, setPorts] = useState<PortStatus[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [selectedLogSvc, setSelectedLogSvc] = useState<string>("caddy");
  const [logs, setLogs] = useState<string[]>([]);
  const [projectPath, setProjectPath] = useState<string>("");
  const [projectName, setProjectName] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sum, svcs, prts, projs] = await Promise.all([
        api.getHostSummary(),
        api.listServices(),
        api.listPorts(),
        api.listProjects(),
      ]);
      setSummary(sum);
      setServices(svcs);
      setPorts(prts);
      setProjects(projs);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (tab !== "logs") return;
    let active = true;
    api
      .getServiceLogs(selectedLogSvc)
      .then((lines) => {
        if (active) setLogs(lines);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      active = false;
    };
  }, [tab, selectedLogSvc]);

  const filteredServices = useMemo(() => {
    if (category === "all") return services;
    return services.filter((s) => s.category === category);
  }, [services, category]);

  const daemonServices = useMemo(
    () => services.filter((s) => s.is_daemon),
    [services]
  );

  const handleToggleService = async (svc: DetectedService) => {
    setError(null);
    try {
      if (svc.managed_pid) {
        await api.stopService(svc.id);
      } else {
        await api.startService(svc.id);
      }
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleInitProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectPath.trim()) return;
    setError(null);
    try {
      await api.initProject(projectPath.trim(), projectName.trim() || undefined);
      setProjectPath("");
      setProjectName("");
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const navItems: { id: Tab; label: string; icon: typeof Gauge }[] = [
    { id: "overview", label: "Overview", icon: Gauge },
    { id: "services", label: "Services", icon: Box },
    { id: "projects", label: "Projects", icon: FolderKanban },
    { id: "ports", label: "Ports", icon: Network },
    { id: "logs", label: "Logs", icon: ScrollText },
  ];

  return (
    <div className="flex h-screen overflow-hidden bg-zinc-950 text-zinc-100">
      <aside className="flex w-56 shrink-0 flex-col border-r border-zinc-800/80 bg-zinc-950/90 px-3 py-4">
        <div className="mb-6 flex items-center gap-2.5 px-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-500/15 text-orange-400 ring-1 ring-orange-500/30">
            <Terminal className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight">OxEnv</div>
            <div className="text-[11px] text-zinc-500">Rust Local Env</div>
          </div>
        </div>

        <nav className="flex flex-1 flex-col gap-1">
          {navItems.map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors ${
                  active
                    ? "bg-zinc-800/80 text-white"
                    : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            );
          })}
        </nav>

        <div className="mt-auto rounded-lg border border-zinc-800/80 bg-zinc-900/50 p-3 text-xs text-zinc-400">
          <div className="flex items-center gap-1.5 font-medium text-zinc-200">
            <Activity className="h-3.5 w-3.5 text-orange-400" />
            {api.isDesktop() ? "Native Engine" : "Browser Preview"}
          </div>
          <div className="mt-1 truncate text-[11px] text-zinc-500">
            {summary?.oxenv_home ?? "Loading..."}
          </div>
        </div>
      </aside>

      <main className="flex flex-1 flex-col overflow-hidden">
        <header className="flex items-center justify-between border-b border-zinc-800/80 px-6 py-4">
          <div>
            <h1 className="text-lg font-semibold tracking-tight capitalize">
              {tab}
            </h1>
            <p className="text-xs text-zinc-400">
              {summary
                ? `${summary.os} · ${summary.arch} · ${summary.cpu_count} CPUs`
                : "Inspecting local host..."}
            </p>
          </div>
          <button
            onClick={() => void refreshAll()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </header>

        <div className="flex-1 overflow-y-auto p-6">
          {error && (
            <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200">
              {error}
            </div>
          )}

          {tab === "overview" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    label: "Installed",
                    value: summary?.installed_count ?? 0,
                    sub: `of ${services.length} catalog items`,
                  },
                  {
                    label: "Running",
                    value: summary?.running_count ?? 0,
                    sub: "active daemon services",
                  },
                  {
                    label: "Projects",
                    value: summary?.project_count ?? 0,
                    sub: ".oxenv.toml workspaces",
                  },
                  {
                    label: "Memory",
                    value: summary
                      ? `${Math.round((summary.used_memory_mb / Math.max(summary.total_memory_mb, 1)) * 100)}%`
                      : "-",
                    sub: summary
                      ? `${summary.used_memory_mb} / ${summary.total_memory_mb} MB`
                      : "",
                  },
                ].map((card) => (
                  <div
                    key={card.label}
                    className="rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4"
                  >
                    <div className="text-xs text-zinc-400">{card.label}</div>
                    <div className="mt-2 text-2xl font-semibold tabular-nums">
                      {card.value}
                    </div>
                    <div className="mt-1 text-[11px] text-zinc-500">
                      {card.sub}
                    </div>
                  </div>
                ))}
              </div>

              <section className="rounded-xl border border-zinc-800/80 bg-zinc-900/40">
                <div className="border-b border-zinc-800/80 px-4 py-3 text-sm font-medium">
                  Detected Daemons
                </div>
                <div className="divide-y divide-zinc-800/60">
                  {daemonServices.map((svc) => (
                    <div
                      key={svc.id}
                      className="flex items-center justify-between px-4 py-3"
                    >
                      <div>
                        <div className="text-sm font-medium">{svc.name}</div>
                        <div className="text-xs text-zinc-500">
                          {svc.version ?? svc.description}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        {svc.port && (
                          <span className="font-mono text-xs text-zinc-400">
                            :{svc.port}
                          </span>
                        )}
                        <StatusBadge status={svc.status} />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {tab === "services" && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {(Object.keys(CATEGORY_LABELS) as (ServiceCategory | "all")[]).map(
                  (cat) => (
                    <button
                      key={cat}
                      onClick={() => setCategory(cat)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                        category === cat
                          ? "border-orange-500/40 bg-orange-500/15 text-orange-300"
                          : "border-zinc-800 bg-zinc-900/50 text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {CATEGORY_LABELS[cat]}
                    </button>
                  )
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {filteredServices.map((svc) => (
                  <div
                    key={svc.id}
                    className="flex flex-col justify-between rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold">
                            {svc.name}
                          </span>
                          <span className="text-[11px] uppercase tracking-wider text-zinc-500">
                            {CATEGORY_LABELS[svc.category]}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-zinc-400">
                          {svc.description}
                        </p>
                      </div>
                      <StatusBadge status={svc.status} />
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-zinc-800/60 pt-3 text-xs">
                      <span className="truncate font-mono text-zinc-500">
                        {svc.version ?? "Not detected on PATH"}
                      </span>
                      {svc.is_daemon && svc.installed && (
                        <button
                          onClick={() => void handleToggleService(svc)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
                        >
                          {svc.managed_pid ? (
                            <>
                              <Square className="h-3 w-3" /> Stop
                            </>
                          ) : (
                            <>
                              <Play className="h-3 w-3" /> Start
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "projects" && (
            <div className="space-y-6">
              <form
                onSubmit={handleInitProject}
                className="flex flex-col gap-3 rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4 sm:flex-row"
              >
                <input
                  value={projectPath}
                  onChange={(e) => setProjectPath(e.target.value)}
                  placeholder="/path/to/project"
                  className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 outline-none focus:border-orange-500/50"
                />
                <input
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="Optional name"
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 outline-none focus:border-orange-500/50 sm:w-48"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-orange-500 px-4 py-2 text-xs font-medium text-zinc-950 hover:bg-orange-400"
                >
                  Init .oxenv.toml
                </button>
              </form>

              <div className="divide-y divide-zinc-800/60 rounded-xl border border-zinc-800/80 bg-zinc-900/40">
                {projects.length === 0 ? (
                  <div className="p-6 text-center text-xs text-zinc-500">
                    No projects registered yet. Initialize one above or run{" "}
                    <code className="text-zinc-300">oxenv project init</code>.
                  </div>
                ) : (
                  projects.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between px-4 py-3"
                    >
                      <div>
                        <div className="text-sm font-medium">{p.name}</div>
                        <div className="font-mono text-xs text-zinc-500">
                          {p.path}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono text-xs text-orange-300">
                          {p.domain ?? "-"}
                        </div>
                        <div className="text-[11px] text-zinc-500">
                          TLS: {p.tls ? "enabled" : "off"}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === "ports" && (
            <div className="overflow-hidden rounded-xl border border-zinc-800/80 bg-zinc-900/40">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-800/80 text-zinc-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Port</th>
                    <th className="px-4 py-3 font-medium">Service</th>
                    <th className="px-4 py-3 font-medium">State</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {ports.map((p) => (
                    <tr key={p.port}>
                      <td className="px-4 py-3 font-mono text-zinc-200">
                        {p.port}
                      </td>
                      <td className="px-4 py-3 text-zinc-300">
                        {p.service_name ?? "-"}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={
                            p.listening ? "text-emerald-400" : "text-zinc-500"
                          }
                        >
                          {p.listening ? "Listening" : "Free"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === "logs" && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <select
                  value={selectedLogSvc}
                  onChange={(e) => setSelectedLogSvc(e.target.value)}
                  className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-100 outline-none"
                >
                  {daemonServices.map((svc) => (
                    <option key={svc.id} value={svc.id}>
                      {svc.name}
                    </option>
                  ))}
                </select>
              </div>
              <pre className="min-h-64 overflow-x-auto rounded-xl border border-zinc-800/80 bg-zinc-950 p-4 font-mono text-xs leading-relaxed text-zinc-300">
                {logs.length > 0
                  ? logs.join("\n")
                  : `No logs recorded for '${selectedLogSvc}'.`}
              </pre>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
