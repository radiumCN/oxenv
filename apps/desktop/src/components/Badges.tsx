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
    running: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    stopped: "bg-zinc-800 text-zinc-300 border-zinc-700",
    installed: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    not_installed: "bg-zinc-900 text-zinc-500 border-zinc-800",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${styles[status]}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          status === "running"
            ? "bg-emerald-400"
            : status === "installed"
              ? "bg-sky-400"
              : "bg-zinc-500"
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
      className={`rounded border px-1.5 py-0.5 text-[10px] uppercase tracking-wider ${cls}`}
    >
      {MESSAGES[locale].origin[origin]}
    </span>
  );
}
