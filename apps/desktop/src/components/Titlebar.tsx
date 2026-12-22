import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, Square, Terminal, X } from "lucide-react";
import { MESSAGES, type Locale } from "../i18n";

export function Titlebar({
  locale,
  isMaximized,
}: {
  locale: Locale;
  isMaximized: boolean;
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
      className="flex h-9 shrink-0 cursor-default select-none items-center justify-between border-b border-zinc-800 bg-zinc-900/90 pl-3"
    >
      <div className="pointer-events-none flex items-center gap-2 text-xs">
        <div className="flex h-5 w-5 items-center justify-center rounded bg-orange-500/15 text-orange-400 ring-1 ring-orange-500/30">
          <Terminal className="h-3 w-3" />
        </div>
        <span className="font-semibold tracking-tight text-zinc-200">
          OxEnv
        </span>
        <span className="text-[11px] text-zinc-500">· {t.brandSubtitle}</span>
      </div>
      <div className="flex h-full items-center">
        <button
          onClick={() => void getCurrentWindow().minimize()}
          aria-label={t.window.minimize}
          className="flex h-full w-11 items-center justify-center text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={() => void getCurrentWindow().toggleMaximize()}
          aria-label={t.window.maximize}
          className="flex h-full w-11 items-center justify-center text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
        >
          {isMaximized ? (
            <Copy className="h-3 w-3" />
          ) : (
            <Square className="h-3 w-3" />
          )}
        </button>
        <button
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
