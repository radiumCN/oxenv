import { Gauge, Settings, Terminal, Wrench } from "lucide-react";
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
    <aside className="flex w-[224px] shrink-0 flex-col border-r border-zinc-800/80 bg-zinc-950 px-3 py-3">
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
      <div className="oxenv-scroll min-h-0 flex-1 space-y-4 overflow-y-auto pr-0.5">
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
                  <span className="text-[11px] font-medium text-zinc-500">
                    {t.categories[cat]}
                  </span>
                  <span className="h-px flex-1 bg-zinc-800/70" />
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
                      className={`flex h-9 cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 transition-colors ${
                        selected
                          ? "bg-orange-500/12 text-orange-100"
                          : "text-zinc-200 hover:bg-zinc-900"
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
                        <ServiceIcon id={svc.id} size="xs" />
                        <span className="truncate">{svc.name}</span>
                      </button>
                      {svc.is_daemon &&
                        (isExternal ? (
                          <span
                            title={t.services.externalTooltip}
                            className="inline-flex h-4 w-7 shrink-0 items-center justify-end pr-0.5"
                          >
                            <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.6)]" />
                          </span>
                        ) : (
                          <button
                            type="button"
                            role="switch"
                            aria-checked={running}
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
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleService(svc);
                            }}
                            className={`relative inline-flex h-[18px] w-[32px] shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                              running ? "bg-emerald-500" : "bg-zinc-700/80"
                            }`}
                          >
                            <span
                              className={`inline-block h-[14px] w-[14px] rounded-full bg-white shadow transition-transform ${
                                running
                                  ? "translate-x-[16px]"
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
          })
        )}
      </div>

      {/* FlyEnv-style clean "其他" section pinned at bottom */}
      <div className="mt-3 space-y-1 border-t border-zinc-800/70 pt-3">
        <div className="px-2 pb-0.5 text-[11px] font-medium text-zinc-500">
          {t.workspace.sidebarOther}
        </div>
        <button
          onClick={() => onSelectTab("overview")}
          className={`flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] transition-colors ${
            tab === "overview"
              ? "bg-orange-500/12 font-medium text-orange-200"
              : "text-zinc-300 hover:bg-zinc-900 hover:text-white"
          }`}
        >
          <Gauge className="h-4 w-4 shrink-0 text-zinc-400" />
          <span>{t.nav.overview}</span>
        </button>
        <button
          onClick={() => onSelectTab(isToolboxActive ? tab : "sites")}
          className={`flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] transition-colors ${
            isToolboxActive
              ? "bg-orange-500/12 font-medium text-orange-200"
              : "text-zinc-300 hover:bg-zinc-900 hover:text-white"
          }`}
        >
          <Wrench className="h-4 w-4 shrink-0 text-zinc-400" />
          <span>{t.workspace.navToolbox}</span>
        </button>
        <button
          onClick={() => onSelectTab("settings")}
          className={`flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] transition-colors ${
            tab === "settings"
              ? "bg-orange-500/12 font-medium text-orange-200"
              : "text-zinc-300 hover:bg-zinc-900 hover:text-white"
          }`}
        >
          <Settings className="h-4 w-4 shrink-0 text-zinc-400" />
          <span>{t.nav.settings}</span>
        </button>
      </div>
    </aside>
  );
}
