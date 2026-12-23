import { MESSAGES, type Locale } from "../i18n";
import type { InstallProgress } from "../types";

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function InstallProgressBanner({
  progress,
  locale,
}: {
  progress: InstallProgress;
  locale: Locale;
}) {
  const t = MESSAGES[locale];
  const hasTotal =
    progress.phase === "downloading" &&
    progress.total_bytes != null &&
    progress.total_bytes > 0;
  const pct = hasTotal
    ? Math.min(
        100,
        Math.round((progress.downloaded_bytes / progress.total_bytes!) * 100)
      )
    : null;

  return (
    <div className="rounded-xl border border-orange-500/30 bg-orange-500/10 p-4 text-xs text-orange-200">
      <div className="flex flex-wrap items-center justify-between gap-2 font-medium">
        <span>
          {t.versions.phaseLabels[progress.phase]}: {progress.service_id}{" "}
          {progress.version}
        </span>
        {hasTotal ? (
          <span className="font-mono text-[11px] tabular-nums">
            {formatMb(progress.downloaded_bytes)} /{" "}
            {formatMb(progress.total_bytes!)} ({pct}%)
          </span>
        ) : progress.phase === "downloading" &&
          progress.downloaded_bytes > 0 ? (
          <span className="font-mono text-[11px] tabular-nums">
            {formatMb(progress.downloaded_bytes)}
          </span>
        ) : null}
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-900">
        {progress.phase === "done" ? (
          <div className="h-full w-full bg-emerald-400 transition-all" />
        ) : pct !== null ? (
          <div
            className="h-full bg-orange-400 transition-all"
            style={{ width: `${pct}%` }}
          />
        ) : (
          <div className="oxenv-progress-indeterminate h-full w-1/3 rounded-full bg-orange-400/80" />
        )}
      </div>
      {progress.message && (
        <div
          className="mt-2 truncate font-mono text-[11px] opacity-80"
          title={progress.message}
        >
          {progress.message}
        </div>
      )}
    </div>
  );
}
