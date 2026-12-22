import {
  Activity,
  ChevronRight,
  Cpu,
  Layers,
  PackageCheck,
} from "lucide-react";
import { OriginBadge, StatusBadge } from "../components/Badges";
import { ServiceIcon } from "../components/ServiceIcon";
import { MESSAGES, type Locale } from "../i18n";
import type { DetectedService, HostSummary, ResolvedEnv } from "../types";

export function OverviewTab({
  locale,
  summary,
  services,
  daemonServices,
  currentEnv,
  serviceDesc,
  onOpenService,
}: {
  locale: Locale;
  summary: HostSummary | null;
  services: DetectedService[];
  daemonServices: DetectedService[];
  currentEnv: ResolvedEnv | null;
  serviceDesc: (svc: DetectedService) => string;
  onOpenService?: (serviceId: string, subTab?: "service" | "data") => void;
}) {
  const t = MESSAGES[locale];
  const memPct = summary
    ? Math.round(
        (summary.used_memory_mb / Math.max(summary.total_memory_mb, 1)) * 100
      )
    : null;
  const fmtGb = (mb: number) => `${(mb / 1024).toFixed(1)}`;

  return (
    <div className="max-w-5xl space-y-5">
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        {[
          {
            label: t.overview.installed,
            value: summary?.installed_count ?? 0,
            sub: t.overview.ofCatalog(services.length),
            icon: <PackageCheck className="h-3.5 w-3.5 text-zinc-400" />,
            bar: null as number | null,
          },
          {
            label: t.overview.running,
            value: summary?.running_count ?? 0,
            sub: t.overview.managedByOxenv(summary?.managed_running_count ?? 0),
            icon: <Activity className="h-3.5 w-3.5 text-emerald-400" />,
            bar: null as number | null,
          },
          {
            label: t.overview.localVersions,
            value: summary?.installed_version_count ?? 0,
            sub: t.overview.underOxenvApps,
            icon: <Layers className="h-3.5 w-3.5 text-orange-400" />,
            bar: null as number | null,
          },
          {
            label: t.overview.memory,
            value: memPct !== null ? `${memPct}%` : "-",
            sub: summary
              ? `${fmtGb(summary.used_memory_mb)} / ${fmtGb(summary.total_memory_mb)} GB`
              : "",
            icon: <Cpu className="h-3.5 w-3.5 text-zinc-400" />,
            bar: memPct,
          },
        ].map((card) => (
          <div key={card.label} className="oxenv-card px-4 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-zinc-400">
                {card.label}
              </span>
              {card.icon}
            </div>
            <div className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-zinc-100">
              {card.value}
            </div>
            <div className="mt-0.5 text-[11px] font-normal text-zinc-400/80">
              {card.sub}
            </div>
            {card.bar !== null && (
              <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-zinc-800/90">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    card.bar >= 85
                      ? "bg-amber-400"
                      : card.bar >= 65
                        ? "bg-orange-400"
                        : "bg-emerald-400"
                  }`}
                  style={{ width: `${Math.min(100, Math.max(0, card.bar))}%` }}
                />
              </div>
            )}
          </div>
        ))}
      </div>

      {currentEnv?.project_name && (
        <section className="oxenv-card p-4">
          <div className="flex items-center justify-between">
            <div className="text-xs font-medium text-zinc-200">
              {t.overview.activeWorkspace(currentEnv.project_name)}
            </div>
            <span className="font-mono text-[11px] text-zinc-500">
              {currentEnv.config_path}
            </span>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {currentEnv.resolved_runtimes.map((r) => (
              <span
                key={r.service_id}
                className="rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 font-mono text-xs text-zinc-200"
              >
                {r.service_id} {r.resolved_version}{" "}
                <span className="text-zinc-500">
                  (
                  {r.source === "project"
                    ? t.overview.sourceProject
                    : t.overview.sourceDefault}
                  )
                </span>
              </span>
            ))}
            {Object.entries(currentEnv.missing_runtimes).map(([id, ver]) => (
              <span
                key={id}
                className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 font-mono text-xs text-amber-300"
              >
                {id} {ver} ({t.overview.missingTag})
              </span>
            ))}
          </div>
        </section>
      )}

      <section className="oxenv-card overflow-hidden">
        <div className="border-b border-white/[0.06] px-4 py-2.5 text-xs font-semibold tracking-tight text-zinc-300">
          {t.overview.detectedDaemons}
        </div>
        <div className="divide-y divide-white/[0.04]">
          {daemonServices.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-400">
              {t.overview.noInstalledDaemons}
            </div>
          ) : (
            daemonServices.map((svc) => (
              <button
                type="button"
                key={svc.id}
                onClick={() => onOpenService?.(svc.id)}
                className="flex w-full cursor-pointer items-center justify-between px-4 py-3 text-left transition-colors hover:bg-white/[0.03]"
              >
                <div className="flex items-center gap-3">
                  <ServiceIcon id={svc.id} size="sm" />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-zinc-100">
                        {svc.name}
                      </span>
                      <OriginBadge origin={svc.origin} locale={locale} />
                    </div>
                    <div className="text-xs text-zinc-500">
                      {svc.owner_pid
                        ? `PID ${svc.owner_pid}${
                            svc.owner_process ? ` · ${svc.owner_process}` : ""
                          }`
                        : (svc.version ?? serviceDesc(svc))}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {svc.status === "running" &&
                    (svc.id === "mysql" ||
                      svc.id === "mariadb" ||
                      svc.id === "postgres" ||
                      svc.id === "redis") && (
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenService?.(svc.id, "data");
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.stopPropagation();
                            onOpenService?.(svc.id, "data");
                          }
                        }}
                        className="oxenv-btn-quiet h-6 px-2 text-[11px]"
                      >
                        {svc.id === "redis"
                          ? locale === "zh" ? "查数据" : "Browse"
                          : locale === "zh" ? "数据库" : "DBs"}
                      </span>
                    )}
                  {svc.port && (
                    <span className="font-mono text-xs text-zinc-400">
                      :{svc.port}
                    </span>
                  )}
                  <StatusBadge status={svc.status} locale={locale} />
                  <ChevronRight className="h-3.5 w-3.5 text-zinc-600" />
                </div>
              </button>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
