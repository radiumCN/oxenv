import {
  Activity,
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
import { MESSAGES, type Locale } from "../i18n";
import type { HostSummary } from "../types";

export type Tab =
  | "overview"
  | "services"
  | "versions"
  | "sites"
  | "projects"
  | "ports"
  | "logs"
  | "settings";

const NAV_ITEMS: { id: Tab; icon: typeof Gauge }[] = [
  { id: "overview", icon: Gauge },
  { id: "services", icon: Box },
  { id: "versions", icon: Layers },
  { id: "sites", icon: Globe },
  { id: "projects", icon: FolderKanban },
  { id: "ports", icon: Network },
  { id: "logs", icon: ScrollText },
  { id: "settings", icon: Settings },
];

export function Sidebar({
  tab,
  onSelectTab,
  locale,
  isDesktop,
  appVersion,
  summary,
}: {
  tab: Tab;
  onSelectTab: (tab: Tab) => void;
  locale: Locale;
  isDesktop: boolean;
  appVersion: string;
  summary: HostSummary | null;
}) {
  const t = MESSAGES[locale];
  return (
    <aside className="flex w-56 shrink-0 flex-col border-r border-zinc-800 bg-zinc-950 px-3 py-4">
      {!isDesktop && (
        <div className="mb-6 flex items-center gap-2.5 px-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-500/15 text-orange-400 ring-1 ring-orange-500/30">
            <Terminal className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight">OxEnv</div>
            <div className="text-[11px] text-zinc-500">{t.brandSubtitle}</div>
          </div>
        </div>
      )}

      <nav className="flex flex-1 flex-col gap-1">
        {NAV_ITEMS.map(({ id, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              onClick={() => onSelectTab(id)}
              className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors ${
                active
                  ? "bg-zinc-800/80 text-white"
                  : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.nav[id]}
            </button>
          );
        })}
      </nav>

      <div className="mt-auto rounded-lg border border-zinc-800/80 bg-zinc-900/50 p-3 text-xs text-zinc-400">
        <div className="flex items-center justify-between gap-2 font-medium text-zinc-200">
          <span className="inline-flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5 text-orange-400" />
            {isDesktop ? t.nativeEngine : t.browserPreview}
          </span>
          <span className="font-mono text-[10px] text-zinc-500">
            v{appVersion}
          </span>
        </div>
        <div className="mt-1 text-[11px] text-zinc-500">
          {summary
            ? `${summary.running_count} ${t.overview.running}`
            : t.loading}
        </div>
      </div>
    </aside>
  );
}
