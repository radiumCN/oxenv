import {
  Box,
  FolderKanban,
  Gauge,
  Globe,
  Layers,
  Network,
  ScrollText,
  Settings,
  Terminal,
} from "lucide-react";
import { ServiceIcon } from "./ServiceIcon";
import { MESSAGES, type Locale } from "../i18n";
import type { DetectedService, ServiceCategory } from "../types";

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

const PRIMARY_NAV: {
  id: Exclude<Tab, "workspace" | "settings" | "logs">;
  icon: typeof Gauge;
}[] = [
  { id: "overview", icon: Gauge },
  { id: "services", icon: Box },
  { id: "versions", icon: Layers },
  { id: "sites", icon: Globe },
  { id: "projects", icon: FolderKanban },
  { id: "ports", icon: Network },
];

const GROUP_ORDER: ServiceCategory[] = [
  "web_server",
  "database",
  "cache",
  "queue",
  "runtime",
  "tool",
];

export function Sidebar({
  tab,
  activeServiceId,
  onSelectTab,
  onSelectService,
  onToggleService,
  isBusy,
  services,
  locale,
  isDesktop,
}: {
  tab: Tab;
  activeServiceId: string | null;
  onSelectTab: (tab: Tab) => void;
  onSelectService: (serviceId: string) => void;
  onToggleService: (svc: DetectedService) => void;
  isBusy: (key: string) => boolean;
  services: DetectedService[];
  locale: Locale;
  isDesktop: boolean;
}) {
  const t = MESSAGES[locale];
  const installed = services.filter(
    (s) => s.installed || s.status === "running"
  );

  return (
    <aside className="flex w-[224px] shrink-0 flex-col border-r border-zinc-800/80 bg-zinc-950 px-2.5 py-2.5">
      {!isDesktop && (
        <div className="mb-3 flex items-center gap-2 px-2 py-1">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-500/15 text-orange-400 ring-1 ring-orange-500/30">
            <Terminal className="h-3.5 w-3.5" />
          </div>
          <span className="text-sm font-semibold tracking-tight text-zinc-100">
            OxEnv
          </span>
        </div>
      )}

      {/* Scrollable clean navigation */}
      <div className="oxenv-scroll min-h-0 flex-1 space-y-3 overflow-y-auto pr-0.5">
        <nav className="grid grid-cols-1 gap-0.5">
          {PRIMARY_NAV.map(({ id, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                onClick={() => onSelectTab(id)}
                className={`flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-[13px] transition-colors ${
                  active
                    ? "bg-zinc-800/80 font-medium text-white"
                    : "text-zinc-400 hover:bg-zinc-900/90 hover:text-zinc-100"
                }`}
              >
                <Icon
                  className={`h-3.5 w-3.5 shrink-0 ${
                    active ? "text-orange-400" : "text-zinc-500"
                  }`}
                />
                <span>{t.nav[id]}</span>
              </button>
            );
          })}
        </nav>

        {installed.length > 0 && (
          <div className="space-y-2.5 border-t border-zinc-800/60 pt-2.5">
            {GROUP_ORDER.map((cat) => {
              const items = installed.filter((s) => s.category === cat);
              if (items.length === 0) return null;
              return (
                <div key={cat} className="space-y-0.5">
                  <div className="px-2.5 pb-0.5 text-[10px] font-medium uppercase tracking-wider text-zinc-500/90">
                    {t.categories[cat]}
                  </div>
                  {items.map((svc) => {
                    const selected =
                      tab === "workspace" && activeServiceId === svc.id;
                    const running = svc.status === "running";
                    const isExternal = svc.origin === "external";
                    return (
                      <div
                        key={svc.id}
                        className={`flex h-8 items-center justify-between gap-2 rounded-lg px-2 transition-colors ${
                          selected
                            ? "bg-orange-500/12 text-orange-100"
                            : "text-zinc-300 hover:bg-zinc-900/90 hover:text-white"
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
                        {svc.is_daemon &&
                          (isExternal ? (
                            <span
                              title={t.services.externalTooltip}
                              className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-emerald-400/90"
                            >
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                              {t.origin.external}
                            </span>
                          ) : (
                            <button
                              type="button"
                              role="switch"
                              aria-checked={running}
                              disabled={isBusy(`svc:${svc.id}:toggle`)}
                              title={running ? t.services.stop : t.services.start}
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleService(svc);
                              }}
                              className={`relative inline-flex h-[15px] w-[26px] shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
                                running ? "bg-emerald-500" : "bg-zinc-700/90"
                              }`}
                            >
                              <span
                                className={`inline-block h-[11px] w-[11px] rounded-full bg-white shadow-sm transition-transform ${
                                  running
                                    ? "translate-x-[13px]"
                                    : "translate-x-[2px]"
                                }`}
                              />
                            </button>
                          ))}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Minimal pinned footer: Logs + Settings */}
      <div className="mt-2 flex items-center gap-1 border-t border-zinc-800/60 pt-2">
        <button
          onClick={() => onSelectTab("logs")}
          className={`flex h-8 flex-1 items-center gap-2 rounded-lg px-2.5 text-xs transition-colors ${
            tab === "logs"
              ? "bg-zinc-800/80 font-medium text-white"
              : "text-zinc-400 hover:bg-zinc-900/90 hover:text-zinc-100"
          }`}
        >
          <ScrollText className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
          <span>{t.nav.logs}</span>
        </button>
        <button
          onClick={() => onSelectTab("settings")}
          className={`flex h-8 flex-1 items-center gap-2 rounded-lg px-2.5 text-xs transition-colors ${
            tab === "settings"
              ? "bg-zinc-800/80 font-medium text-white"
              : "text-zinc-400 hover:bg-zinc-900/90 hover:text-zinc-100"
          }`}
        >
          <Settings className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
          <span>{t.nav.settings}</span>
        </button>
      </div>
    </aside>
  );
}
