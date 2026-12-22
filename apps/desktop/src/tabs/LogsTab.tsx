import { Copy, FolderOpen } from "lucide-react";
import { Select } from "../components/Select";
import { ServiceIcon } from "../components/ServiceIcon";
import { MESSAGES, type Locale } from "../i18n";
import type { DetectedService } from "../types";

export function LogsTab({
  locale,
  daemonServices,
  selectedLogSvc,
  liveLogs,
  logs,
  confirmClearLogs,
  onSelectLogSvc,
  onToggleLiveLogs,
  onCopyLogs,
  onOpenLogsDir,
  onClearLogs,
}: {
  locale: Locale;
  daemonServices: DetectedService[];
  selectedLogSvc: string;
  liveLogs: boolean;
  logs: string[];
  confirmClearLogs: boolean;
  onSelectLogSvc: (id: string) => void;
  onToggleLiveLogs: (val: boolean) => void;
  onCopyLogs: () => void;
  onOpenLogsDir: () => void;
  onClearLogs: () => void;
}) {
  const t = MESSAGES[locale];
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <Select
          value={selectedLogSvc}
          onChange={onSelectLogSvc}
          className="min-w-[160px]"
          options={daemonServices.map((svc) => ({
            value: svc.id,
            label: svc.name,
            icon: <ServiceIcon id={svc.id} size="xs" />,
          }))}
        />
        <label className="inline-flex items-center gap-1.5 text-xs text-zinc-300">
          <input
            type="checkbox"
            checked={liveLogs}
            onChange={(e) => onToggleLiveLogs(e.target.checked)}
            className="accent-orange-500"
          />
          {t.logs.liveStream}
        </label>
        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={onCopyLogs}
            disabled={logs.length === 0}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--ox-input-border)] bg-[var(--ox-surface)] px-2.5 py-1 text-xs text-zinc-200 hover:bg-[var(--ox-hover)] disabled:opacity-40"
          >
            <Copy className="h-3 w-3" />
            {t.logs.copyLogs}
          </button>
          <button
            onClick={onOpenLogsDir}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--ox-input-border)] bg-[var(--ox-surface)] px-2.5 py-1 text-xs text-zinc-200 hover:bg-[var(--ox-hover)]"
          >
            <FolderOpen className="h-3 w-3" />
            {t.logs.openFolder}
          </button>
          <button
            onClick={onClearLogs}
            className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
              confirmClearLogs
                ? "border-red-500/60 bg-red-500/20 text-red-200"
                : "border-zinc-800 text-zinc-400 hover:border-red-500/40 hover:text-red-300"
            }`}
          >
            {confirmClearLogs ? t.logs.confirmClear : t.logs.clearLogs}
          </button>
        </div>
      </div>
      <pre className="min-h-64 overflow-x-auto rounded-xl border border-[var(--ox-surface-border)] bg-zinc-950 p-4 font-mono text-xs leading-relaxed text-zinc-300">
        {logs.length > 0 ? logs.join("\n") : t.logs.emptyLogs(selectedLogSvc)}
      </pre>
    </div>
  );
}
