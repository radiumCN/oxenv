import {
  Activity,
  Box,
  FolderKanban,
  FolderOpen,
  Gauge,
  Globe,
  Layers,
  Network,
  Play,
  RefreshCw,
  ScrollText,
  Settings,
  Square,
  Terminal,
} from "lucide-react";
import { ServiceIcon } from "./ServiceIcon";
import { MESSAGES, type Locale } from "../i18n";
import type { DetectedService, HostSummary, ServiceCategory } from "../types";

export type Tab =
  | "overview"
  | "services"
  | "workspace"
  | "versions"
  | "sites"
  | "projects"
  | "ports"
  | "logs"
  | "settings";

const NAV_ITEMS: { id: Exclude<Tab, "workspace" | "settings">; icon: typeof Gauge }[] = [
  { id: "overview", icon: Gauge },
  { id: "services", icon: Box },
  { id: "versions", icon: Layers },
  { id: "sites", icon: Globe },
  { id: "projects", icon: FolderKanban },
  { id: "ports", icon: Network },
  { id: "logs", icon: ScrollText },
];

const GROUP_ORDER: ServiceCategory[] = [
  "web_server",
  "runtime",
  "database",
  "cache",
  "queue",
  "tool",
];

export function Sidebar({
  tab,
  activeServiceId,
  onSelectTab,
  onSelectService,
  onToggleService,
  onStartAll,
  onStopAll,
  onRefresh,
  onOpenLogsDir,
  loading,
  isBusy,
  services,
  locale,
  isDesktop,
  appVersion,
  summary,
}: {
  tab: Tab;
  activeServiceId: string | null;
  onSelectTab: (tab: Tab) => void;
  onSelectService: (serviceId: string) => void;
  onToggleService: (svc: DetectedService) => void;
  onStartAll: () => void;
  onStopAll: () => void;
  onRefresh: () => void;
  onOpenLogsDir: () => void;
  loading: boolean;
  isBusy: (key: string) => boolean;
  services: DetectedService[];
  locale: Locale;
  isDesktop: boolean;
  appVersion: string;
  summary: HostSummary | null;
}) {
  const t = MESSAGES[locale];
  const installed = services.filter(
    (s) => s.installed || s.status === "running"
  );

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-zinc-800 bg-zinc-950 px-2.5 py-3">
      {!isDesktop && (
        <div className="mb-3 flex items-center gap-2.5 px-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-500/15 text-orange-400 ring-1 ring-orange-500/30">
            <Terminal className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight">OxEnv</div>
            <div className="text-[11px] text-zinc-500">{t.brandSubtitle}</div>
          </div>
        </div>
      )}

      {/* FlyEnv-style top quick-action strip */}
      <div className="mb-3 grid grid-cols-4 gap-1 rounded-lg border border-zinc-800/70 bg-zinc-900/40 p-1">
        <button
          type="button"
          onClick={onStartAll}
          disabled={isBusy("batch:start-all")}
          title={t.workspace.sidebarQuickStart}
          className="flex h-7 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-emerald-500/15 hover:text-emerald-300 disabled:opacity-40"
        >
          <Play className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onStopAll}
          disabled={isBusy("batch:stop-all")}
          title={t.workspace.sidebarQuickStop}
          className="flex h-7 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-red-500/15 hover:text-red-300 disabled:opacity-40"
        >
          <Square className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          title={t.workspace.sidebarQuickRefresh}
          className="flex h-7 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-40"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
          />
        </button>
        <button
          type="button"
          onClick={onOpenLogsDir}
          title={t.workspace.sidebarQuickLogs}
          className="flex h-7 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
        >
          <FolderOpen className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Scrollable core nav + grouped installed services */}
      <div className="oxenv-scroll min-h-0 flex-1 space-y-4 overflow-y-auto pr-0.5">
        <nav className="flex flex-col gap-0.5">
          {NAV_ITEMS.map(({ id, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                onClick={() => onSelectTab(id)}
                className={`flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] transition-colors ${
                  active
                    ? "bg-zinc-800/80 font-medium text-white"
                    : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                {t.nav[id]}
              </button>
            );
          })}
        </nav>

        {installed.length > 0 && (
          <div className="space-y-3 border-t border-zinc-800/70 pt-3">
            {GROUP_ORDER.map((cat) => {
              const items = installed.filter((s) => s.category === cat);
              if (items.length === 0) return null;
              return (
                <div key={cat} className="space-y-1">
                  <div className="px-2 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                    {t.categories[cat]}
                  </div>
                  {items.map((svc) => {
                    const selected =
                      tab === "workspace" && activeServiceId === svc.id;
                    const running = svc.status === "running";
                    const toggleDisabled =
                      svc.origin === "external" ||
                      isBusy(`svc:${svc.id}:toggle`);
                    return (
                      <div
                        key={svc.id}
                        className={`group flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 transition-colors ${
                          selected
                            ? "bg-orange-500/15 text-orange-100 ring-1 ring-orange-500/30"
                            : "text-zinc-300 hover:bg-zinc-900"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectService(svc.id)}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs font-medium"
                        >
                          <ServiceIcon id={svc.id} size="xs" />
                          <span className="truncate">{svc.name}</span>
                        </button>
                        {svc.is_daemon && (
                          <button
                            type="button"
                            role="switch"
                            aria-checked={running}
                            disabled={toggleDisabled}
                            title={
                              svc.origin === "external"
                                ? t.services.externalTooltip
                                : running
                                  ? t.services.stop
                                  : t.services.start
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleService(svc);
                            }}
                            className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                              running ? "bg-emerald-500" : "bg-zinc-700"
                            }`}
                          >
                            <span
                              className={`inline-block h-3 w-3 rounded-full bg-white shadow transition-transform ${
                                running ? "translate-x-3.5" : "translate-x-0.5"
                              }`}
                            />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Pinned bottom Settings + compact status */}
      <div className="mt-2 space-y-2 border-t border-zinc-800/70 pt-2">
        <button
          onClick={() => onSelectTab("settings")}
          className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] transition-colors ${
            tab === "settings"
              ? "bg-zinc-800/80 font-medium text-white"
              : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
          }`}
        >
          <Settings className="h-3.5 w-3.5 shrink-0" />
          {t.nav.settings}
        </button>

        <div className="rounded-lg border border-zinc-800/80 bg-zinc-900/50 px-3 py-2 text-xs text-zinc-400">
          <div className="flex items-center justify-between gap-2 font-medium text-zinc-200">
            <span className="inline-flex items-center gap-1.5">
              <Activity className="h-3 w-3 text-orange-400" />
              {isDesktop ? t.nativeEngine : t.browserPreview}
            </span>
            <span className="font-mono text-[10px] text-zinc-500">
              v{appVersion}
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-zinc-500">
            {summary
              ? `${summary.running_count} ${t.overview.running}`
              : t.loading}
          </div>
        </div>
      </div>
    </aside>
  );
}
