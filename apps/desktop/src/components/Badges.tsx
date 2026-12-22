import { MESSAGES, type Locale } from "../i18n";
import type { ProcessOrigin, ServiceStatus } from "../types";

export function StatusBadge({
  status,
  locale,
}: {
  status: ServiceStatus;
  locale: Locale;
}) {
  const styles: Record<ServiceStatus, string> = {
    running: "oxenv-badge-running",
    stopped: "oxenv-badge-stopped",
    installed: "oxenv-badge-installed",
    not_installed: "oxenv-badge-missing",
  };
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium leading-none ${styles[status]}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          status === "running"
            ? "bg-emerald-500"
            : status === "installed"
              ? "bg-emerald-500/75"
              : "bg-zinc-400"
        }`}
      />
      {MESSAGES[locale].status[status]}
    </span>
  );
}

export function OriginBadge({
  origin,
  locale,
}: {
  origin: ProcessOrigin;
  locale: Locale;
}) {
  if (origin === "none") return null;
  const cls =
    origin === "managed"
      ? "border-orange-500/30 bg-orange-500/10 text-orange-300"
      : "border-zinc-700 bg-zinc-800/80 text-zinc-300";
  return (
    <span
      className={`shrink-0 whitespace-nowrap rounded border px-1.5 py-0.5 text-[10px] uppercase tracking-wider ${cls}`}
    >
      {MESSAGES[locale].origin[origin]}
    </span>
  );
}
