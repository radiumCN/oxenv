import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Copy,
  Minus,
  Play,
  RefreshCw,
  Square,
  Terminal,
  X,
} from "lucide-react";
import { MESSAGES, type Locale } from "../i18n";

export function Titlebar({
  locale,
  appVersion,
  isMaximized,
  loading,
  isBusy,
  onToggleLocale,
  onRefresh,
  onStartAll,
  onStopAll,
}: {
  locale: Locale;
  appVersion: string;
  isMaximized: boolean;
  loading: boolean;
  isBusy: (key: string) => boolean;
  onToggleLocale: () => void;
  onRefresh: () => void;
  onStartAll: () => void;
  onStopAll: () => void;
}) {
  const t = MESSAGES[locale];
  return (
    <div
      data-tauri-drag-region
      onMouseDown={(e) => {
        if (e.button !== 0 || e.detail !== 1) return;
        const target = e.target as HTMLElement | null;
        if (target?.closest("button")) return;
        void getCurrentWindow().startDragging();
      }}
      onDoubleClick={(e) => {
        const target = e.target as HTMLElement | null;
        if (target?.closest("button")) return;
        void getCurrentWindow().toggleMaximize();
      }}
      className="flex h-10 shrink-0 cursor-default select-none items-center justify-between border-b border-zinc-800/90 bg-zinc-950 pl-3.5"
    >
      <div className="pointer-events-none flex items-center gap-2 text-xs">
        <div className="flex h-5 w-5 items-center justify-center rounded-md bg-orange-500/15 text-orange-400 ring-1 ring-orange-500/30">
          <Terminal className="h-3 w-3" />
        </div>
        <span className="font-semibold tracking-tight text-zinc-100">
          OxEnv
        </span>
        <span className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500 ring-1 ring-zinc-800">
          v{appVersion}
        </span>
      </div>

      <div className="flex h-full items-center">
        <div className="mr-2 flex items-center gap-1 border-r border-zinc-800/80 pr-2.5">
          <button
            type="button"
            onClick={onStartAll}
            disabled={isBusy("batch:start-all")}
            title={t.workspace.sidebarQuickStart}
            className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-emerald-500/15 hover:text-emerald-300 disabled:opacity-40"
          >
            <Play className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={onStopAll}
            disabled={isBusy("batch:stop-all")}
            title={t.workspace.sidebarQuickStop}
            className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-red-500/15 hover:text-red-300 disabled:opacity-40"
          >
            <Square className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            title={t.workspace.sidebarQuickRefresh}
            className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-40"
          >
            <RefreshCw
              className={`h-3 w-3 ${loading ? "animate-spin" : ""}`}
            />
          </button>
          <button
            type="button"
            onClick={onToggleLocale}
            className="ml-0.5 flex h-6 items-center justify-center rounded-md px-1.5 text-[11px] font-medium text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
          >
            {locale === "en" ? "中文" : "EN"}
          </button>
        </div>

        <button
          type="button"
          onClick={() => void getCurrentWindow().minimize()}
          aria-label={t.window.minimize}
          className="flex h-full w-11 items-center justify-center text-zinc-400 transition-colors hover:bg-zinc-800/80 hover:text-zinc-100"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => void getCurrentWindow().toggleMaximize()}
          aria-label={t.window.maximize}
          className="flex h-full w-11 items-center justify-center text-zinc-400 transition-colors hover:bg-zinc-800/80 hover:text-zinc-100"
        >
          {isMaximized ? (
            <Copy className="h-3 w-3" />
          ) : (
            <Square className="h-3 w-3" />
          )}
        </button>
        <button
          type="button"
          onClick={() => void getCurrentWindow().close()}
          aria-label={t.window.close}
          className="flex h-full w-11 items-center justify-center text-zinc-400 transition-colors hover:bg-red-600 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
