import { Gauge, Settings, Terminal, Wrench } from "lucide-react";
import { ServiceIcon } from "./ServiceIcon";
import { Switch } from "./Switch";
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
  visibleModuleIds,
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
  visibleModuleIds: Set<string>;
  onSelectTab: (tab: Tab) => void;
  onSelectService: (serviceId: string) => void;
  onToggleService: (svc: DetectedService) => void;
  isBusy: (key: string) => boolean;
  services: DetectedService[];
  locale: Locale;
  isDesktop: boolean;
}) {
  const t = MESSAGES[locale];
  const shownServices = services.filter((s) => visibleModuleIds.has(s.id));
  const isToolboxActive =
    tab === "sites" ||
    tab === "projects" ||
    tab === "ports" ||
    tab === "versions";

  return (
    <aside className="flex w-[220px] shrink-0 flex-col bg-transparent px-3 pb-3 pt-2">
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

      {/* FlyEnv-style clean grouped services list */}
      <div className="oxenv-scroll min-h-0 flex-1 space-y-5 overflow-y-auto pr-0.5">
        {shownServices.length === 0 ? (
          <div className="px-2 py-6 text-center text-[11px] text-zinc-500">
            {t.workspace.modulesHint}
          </div>
        ) : (
          GROUP_ORDER.map((cat) => {
            const items = shownServices.filter((s) => s.category === cat);
            if (items.length === 0) return null;
            return (
              <div key={cat} className="space-y-1">
                <div className="flex items-center gap-2 px-2 pb-0.5">
                  <span className="text-[11px] font-medium tracking-wide text-zinc-500">
                    {t.categories[cat]}
                  </span>
                  <span className="h-px flex-1 bg-zinc-800/40" />
                </div>
                {items.map((svc) => {
                  const selected =
                    tab === "workspace" && activeServiceId === svc.id;
                  const running = svc.status === "running";
                  const isExternal = svc.origin === "external";
                  return (
                    <div
                      key={svc.id}
                      onClick={() => onSelectService(svc.id)}
                      className={`group relative flex h-8.5 cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 transition-all ${
                        selected
                          ? "bg-orange-500/12 text-orange-100 ring-1 ring-orange-500/20 before:absolute before:left-0 before:top-2 before:bottom-2 before:w-[2.5px] before:rounded-full before:bg-orange-400"
                          : "text-zinc-400 hover:bg-[var(--ox-hover)] hover:text-zinc-100"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectService(svc.id);
                        }}
                        className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left text-[13px] font-medium"
                      >
                        <span
                          className={`inline-flex shrink-0 transition-opacity ${
                            selected || running
                              ? "opacity-100"
                              : "opacity-85 group-hover:opacity-100"
                          }`}
                        >
                          <ServiceIcon id={svc.id} size="xs" variant="plain" />
                        </span>
                        <span className="truncate">{svc.name}</span>
                      </button>
                      {svc.is_daemon &&
                        (isExternal ? (
                          <span
                            title={t.services.externalTooltip}
                            className="inline-flex h-4 w-7 shrink-0 items-center justify-end pr-0.5"
                          >
                            <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.65)]" />
                          </span>
                        ) : (
                          <Switch
                            checked={running}
                            disabled={
                              !svc.installed || isBusy(`svc:${svc.id}:toggle`)
                            }
                            title={
                              !svc.installed
                                ? t.services.notDetected
                                : running
                                  ? t.services.stop
                                  : t.services.start
                            }
                            ariaLabel={svc.name}
                            onChange={() => onToggleService(svc)}
                          />
                        ))}
                    </div>
                  );
                })}
              </div>
            );
          })
        )}
      </div>

      {/* FlyEnv-style clean "其他" section pinned at bottom */}
      <div className="mt-3 space-y-1 border-t border-[var(--ox-divider)] pt-3">
        <div className="px-2 pb-0.5 text-[11px] font-medium tracking-wide text-zinc-500">
          {t.workspace.sidebarOther}
        </div>
        <button
          onClick={() => onSelectTab("overview")}
          className={`relative flex h-8.5 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition-all ${
            tab === "overview"
              ? "bg-orange-500/12 text-orange-100 ring-1 ring-orange-500/20 before:absolute before:left-0 before:top-2 before:bottom-2 before:w-[2.5px] before:rounded-full before:bg-orange-400"
              : "text-zinc-400 hover:bg-[var(--ox-hover)] hover:text-zinc-100"
          }`}
        >
          <Gauge className="h-4 w-4 shrink-0 opacity-80" />
          <span>{t.nav.overview}</span>
        </button>
        <button
          onClick={() => onSelectTab(isToolboxActive ? tab : "sites")}
          className={`relative flex h-8.5 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition-all ${
            isToolboxActive
              ? "bg-orange-500/12 text-orange-100 ring-1 ring-orange-500/20 before:absolute before:left-0 before:top-2 before:bottom-2 before:w-[2.5px] before:rounded-full before:bg-orange-400"
              : "text-zinc-400 hover:bg-[var(--ox-hover)] hover:text-zinc-100"
          }`}
        >
          <Wrench className="h-4 w-4 shrink-0 opacity-80" />
          <span>{t.workspace.navToolbox}</span>
        </button>
        <button
          onClick={() => onSelectTab("settings")}
          className={`relative flex h-8.5 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition-all ${
            tab === "settings"
              ? "bg-orange-500/12 text-orange-100 ring-1 ring-orange-500/20 before:absolute before:left-0 before:top-2 before:bottom-2 before:w-[2.5px] before:rounded-full before:bg-orange-400"
              : "text-zinc-400 hover:bg-[var(--ox-hover)] hover:text-zinc-100"
          }`}
        >
          <Settings className="h-4 w-4 shrink-0 opacity-80" />
          <span>{t.nav.settings}</span>
        </button>
      </div>
    </aside>
  );
}
