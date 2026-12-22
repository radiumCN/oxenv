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
}: {
  locale: Locale;
  summary: HostSummary | null;
  services: DetectedService[];
  daemonServices: DetectedService[];
  currentEnv: ResolvedEnv | null;
  serviceDesc: (svc: DetectedService) => string;
}) {
  const t = MESSAGES[locale];
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: t.overview.installed,
            value: summary?.installed_count ?? 0,
            sub: t.overview.ofCatalog(services.length),
          },
          {
            label: t.overview.running,
            value: summary?.running_count ?? 0,
            sub: t.overview.managedByOxenv(summary?.managed_running_count ?? 0),
          },
          {
            label: t.overview.localVersions,
            value: summary?.installed_version_count ?? 0,
            sub: t.overview.underOxenvApps,
          },
          {
            label: t.overview.memory,
            value: summary
              ? `${Math.round(
                  (summary.used_memory_mb /
                    Math.max(summary.total_memory_mb, 1)) *
                    100
                )}%`
              : "-",
            sub: summary
              ? `${summary.used_memory_mb} / ${summary.total_memory_mb} MB`
              : "",
          },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4"
          >
            <div className="text-xs text-zinc-400">{card.label}</div>
            <div className="mt-2 text-2xl font-semibold tabular-nums">
              {card.value}
            </div>
            <div className="mt-1 text-[11px] text-zinc-500">{card.sub}</div>
          </div>
        ))}
      </div>

      {currentEnv?.project_name && (
        <section className="rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4">
          <div className="flex items-center justify-between">
            <div className="text-sm font-medium">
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

      <section className="rounded-xl border border-zinc-800/80 bg-zinc-900/40">
        <div className="border-b border-zinc-800/80 px-4 py-3 text-sm font-medium">
          {t.overview.detectedDaemons}
        </div>
        <div className="divide-y divide-zinc-800/60">
          {daemonServices.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-500">
              {t.overview.noInstalledDaemons}
            </div>
          ) : (
            daemonServices.map((svc) => (
              <div
                key={svc.id}
                className="flex items-center justify-between px-4 py-3"
              >
                <div className="flex items-center gap-3">
                  <ServiceIcon id={svc.id} size="sm" />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium">{svc.name}</span>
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
                  {svc.port && (
                    <span className="font-mono text-xs text-zinc-400">
                      :{svc.port}
                    </span>
                  )}
                  <StatusBadge status={svc.status} locale={locale} />
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
