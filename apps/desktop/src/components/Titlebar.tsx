import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, Play, RefreshCw, Square, X } from "lucide-react";
import { MESSAGES, type Locale } from "../i18n";

export function Titlebar({
  locale,
  appVersion,
  runningCount,
  isMaximized,
  loading,
  isBusy,
  onRefresh,
  onStartAll,
  onStopAll,
}: {
  locale: Locale;
  appVersion: string;
  runningCount: number;
  isMaximized: boolean;
  loading: boolean;
  isBusy: (key: string) => boolean;
  onRefresh: () => void;
  onStartAll: () => void;
  onStopAll: () => void;
}) {
  const t = MESSAGES[locale];
  const isMac =
    typeof navigator !== "undefined" &&
    /Mac|iPhone|iPad|iPod/i.test(navigator.userAgent);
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
      className={`flex h-10 shrink-0 cursor-default select-none items-center justify-between bg-transparent ${
        isMac ? "pl-[76px] pr-3" : "pl-4"
      }`}
    >
      <div className="pointer-events-none flex items-center gap-2 text-xs">
        <img
          src="/oxenv-logo.svg"
          alt="OxEnv"
          draggable={false}
          className="h-[18px] w-[18px] shrink-0 select-none"
        />
        <span className="font-semibold tracking-tight text-zinc-100">
          OxEnv
        </span>
        <span className="rounded-md bg-zinc-900/90 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500 ring-1 ring-zinc-800/80">
          v{appVersion}
        </span>
      </div>

      <div className="flex h-full items-center">
        {/* Compact running status pill + quick batch controls */}
        <div
          className={`flex items-center gap-1 rounded-full border border-[var(--ox-surface-border)] bg-[var(--ox-surface)] px-2 py-0.5 ${
            isMac ? "" : "mr-4"
          }`}
        >
          <span className="mr-1.5 inline-flex items-center gap-1.5 text-[11px] font-medium tabular-nums text-zinc-400">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                runningCount > 0
                  ? "bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.7)]"
                  : "bg-zinc-600"
              }`}
            />
            {locale === "zh"
              ? `${runningCount} 运行中`
              : `${runningCount} active`}
          </span>
          <span className="h-3 w-px bg-[var(--ox-divider)]" />
          <button
            type="button"
            onClick={onStartAll}
            disabled={isBusy("batch:start-all")}
            title={t.workspace.sidebarQuickStart}
            className="flex h-5 w-5 items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-emerald-500/15 hover:text-emerald-400 disabled:opacity-40"
          >
            <Play className="h-2.5 w-2.5" />
          </button>
          <button
            type="button"
            onClick={onStopAll}
            disabled={isBusy("batch:stop-all")}
            title={t.workspace.sidebarQuickStop}
            className="flex h-5 w-5 items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-red-500/15 hover:text-red-400 disabled:opacity-40"
          >
            <Square className="h-2.5 w-2.5" />
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            title={t.workspace.sidebarQuickRefresh}
            className="flex h-5 w-5 items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-[var(--ox-hover)] hover:text-zinc-100 disabled:opacity-40"
          >
            <RefreshCw
              className={`h-2.5 w-2.5 ${loading ? "animate-spin" : ""}`}
            />
          </button>
        </div>

        {!isMac && (
          <>
            <button
              type="button"
              onClick={() => void getCurrentWindow().minimize()}
              aria-label={t.window.minimize}
              className="flex h-full w-11 items-center justify-center text-zinc-400 transition-colors hover:bg-[var(--ox-hover)] hover:text-zinc-100"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void getCurrentWindow().toggleMaximize()}
              aria-label={t.window.maximize}
              className="flex h-full w-11 items-center justify-center text-zinc-400 transition-colors hover:bg-[var(--ox-hover)] hover:text-zinc-100"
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
          </>
        )}
      </div>
    </div>
  );
}
