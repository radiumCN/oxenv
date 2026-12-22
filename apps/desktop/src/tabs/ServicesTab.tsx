import {
  ExternalLink,
  FolderOpen,
  Play,
  RotateCw,
  Square,
  Trash2,
} from "lucide-react";
import { OriginBadge, StatusBadge } from "../components/Badges";
import { ServiceIcon } from "../components/ServiceIcon";
import { MESSAGES, type Locale } from "../i18n";
import type { DetectedService, ServiceCategory } from "../types";

export function ServicesTab({
  locale,
  category,
  onSelectCategory,
  serviceQuery,
  onServiceQueryChange,
  showMissing,
  onToggleShowMissing,
  filteredServices,
  confirmUninstallServiceId,
  onConfirmUninstallServiceId,
  isBusy,
  serviceDesc,
  onStartAll,
  onStopAll,
  onToggleEnabled,
  onRestartService,
  onToggleService,
  onOpenConfigDir,
  onInitPostgres,
  onUninstallService,
  onOpenSystemApps,
  onRevealPath,
}: {
  locale: Locale;
  category: ServiceCategory | "all";
  onSelectCategory: (cat: ServiceCategory | "all") => void;
  serviceQuery: string;
  onServiceQueryChange: (val: string) => void;
  showMissing: boolean;
  onToggleShowMissing: (val: boolean) => void;
  filteredServices: DetectedService[];
  confirmUninstallServiceId: string | null;
  onConfirmUninstallServiceId: (id: string | null) => void;
  isBusy: (key: string) => boolean;
  serviceDesc: (svc: DetectedService) => string;
  onStartAll: () => void;
  onStopAll: () => void;
  onToggleEnabled: (svc: DetectedService) => void;
  onRestartService: (svc: DetectedService) => void;
  onToggleService: (svc: DetectedService) => void;
  onOpenConfigDir: (svcId: string) => void;
  onInitPostgres: () => void;
  onUninstallService: (svc: DetectedService) => void;
  onOpenSystemApps: () => void;
  onRevealPath: (path: string) => void;
}) {
  const t = MESSAGES[locale];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {(Object.keys(t.categories) as (ServiceCategory | "all")[]).map(
            (cat) => (
              <button
                key={cat}
                onClick={() => onSelectCategory(cat)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  category === cat
                    ? "border-orange-500/40 bg-orange-500/15 text-orange-300"
                    : "border-zinc-800 bg-zinc-900/50 text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {t.categories[cat]}
              </button>
            )
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <input
            value={serviceQuery}
            onChange={(e) => onServiceQueryChange(e.target.value)}
            placeholder={t.services.searchPlaceholder}
            className="w-40 rounded-lg border border-zinc-800 bg-zinc-900/60 px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-orange-500/50"
          />
          <label className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
            <input
              type="checkbox"
              checked={showMissing}
              onChange={(e) => onToggleShowMissing(e.target.checked)}
              className="accent-orange-500"
            />
            {t.services.showMissing}
          </label>
          <button
            onClick={onStartAll}
            disabled={isBusy("batch:start-all")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-medium text-zinc-950 transition-colors hover:bg-orange-400 disabled:cursor-wait disabled:opacity-60"
          >
            <Play className="h-3.5 w-3.5" />
            {t.services.startAll}
          </button>
          <button
            onClick={onStopAll}
            disabled={isBusy("batch:stop-all")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-700 disabled:cursor-wait disabled:opacity-60"
          >
            <Square className="h-3.5 w-3.5" />
            {t.services.stopAll}
          </button>
        </div>
      </div>

      {filteredServices.length === 0 ? (
        <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-6 text-center text-xs text-zinc-500">
          {t.services.emptyFiltered}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {filteredServices.map((svc) => (
            <div
              key={svc.id}
              className="flex flex-col justify-between rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <ServiceIcon id={svc.id} size="md" />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold">{svc.name}</span>
                      <OriginBadge origin={svc.origin} locale={locale} />
                      <span className="text-[11px] uppercase tracking-wider text-zinc-500">
                        {t.categories[svc.category]}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-400">
                      {serviceDesc(svc)}
                    </p>
                  </div>
                </div>
                <StatusBadge status={svc.status} locale={locale} />
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/60 pt-3 text-xs">
                <span
                  className="min-w-0 flex-1 truncate font-mono text-zinc-500"
                  title={svc.version ?? svc.binary_path ?? undefined}
                >
                  {svc.default_version
                    ? t.services.defaultPrefix(svc.default_version)
                    : svc.version ??
                      (svc.installed
                        ? (svc.binary_path ?? t.status.installed)
                        : t.services.notDetected)}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  {svc.is_daemon && (
                    <>
                      <button
                        onClick={() => onToggleEnabled(svc)}
                        disabled={isBusy(`svc:${svc.id}:enable`)}
                        className={`rounded-md border px-2 py-1 text-xs font-medium transition-colors disabled:cursor-wait disabled:opacity-60 ${
                          svc.enabled
                            ? "border-orange-500/40 bg-orange-500/15 text-orange-300"
                            : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {svc.enabled ? t.services.enabled : t.services.enable}
                      </button>
                      {svc.installed && svc.managed_pid && (
                        <button
                          onClick={() => onRestartService(svc)}
                          disabled={isBusy(`svc:${svc.id}:restart`)}
                          className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-100 hover:bg-zinc-700 disabled:cursor-wait disabled:opacity-60"
                        >
                          <RotateCw className="h-3 w-3" /> {t.services.restart}
                        </button>
                      )}
                      {svc.installed && (
                        <button
                          onClick={() => onToggleService(svc)}
                          disabled={
                            svc.origin === "external" ||
                            isBusy(`svc:${svc.id}:toggle`)
                          }
                          title={
                            svc.origin === "external"
                              ? t.services.externalTooltip
                              : undefined
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-100 hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {svc.managed_pid ? (
                            <>
                              <Square className="h-3 w-3" /> {t.services.stop}
                            </>
                          ) : (
                            <>
                              <Play className="h-3 w-3" /> {t.services.start}
                            </>
                          )}
                        </button>
                      )}
                    </>
                  )}
                  {svc.is_daemon && svc.installed && (
                    <>
                      <button
                        onClick={() => onOpenConfigDir(svc.id)}
                        title={t.services.openConfig}
                        className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                      >
                        <FolderOpen className="h-3 w-3" />
                      </button>
                      {svc.id === "postgres" && (
                        <button
                          onClick={onInitPostgres}
                          disabled={isBusy("svc:postgres:initdb")}
                          className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-300 hover:border-zinc-700 hover:text-zinc-100 disabled:cursor-wait disabled:opacity-60"
                        >
                          {t.services.initDb}
                        </button>
                      )}
                    </>
                  )}
                  {svc.installed && (
                    <button
                      onClick={() =>
                        onConfirmUninstallServiceId(
                          confirmUninstallServiceId === svc.id ? null : svc.id
                        )
                      }
                      title={t.services.uninstall}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                        confirmUninstallServiceId === svc.id
                          ? "border-red-500/40 bg-red-500/15 text-red-300"
                          : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-red-500/40 hover:text-red-300"
                      }`}
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>{t.services.uninstall}</span>
                    </button>
                  )}
                </div>
              </div>
              {confirmUninstallServiceId === svc.id && (
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/25 bg-red-950/20 px-3 py-2 text-xs">
                  {svc.default_version ? (
                    <>
                      <span className="text-red-200">
                        {t.services.confirmUninstallManaged(
                          svc.name,
                          svc.default_version
                        )}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => onUninstallService(svc)}
                          className="rounded-md bg-red-600 px-2.5 py-1 font-medium text-white hover:bg-red-500"
                        >
                          {t.services.confirmUninstall}
                        </button>
                        <button
                          onClick={() => onConfirmUninstallServiceId(null)}
                          className="rounded-md border border-zinc-700 px-2 py-1 text-zinc-300 hover:bg-zinc-800"
                        >
                          {t.services.cancel}
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <span className="text-zinc-300">
                        {t.services.externalUninstallHint}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          onClick={onOpenSystemApps}
                          className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1 text-zinc-100 hover:bg-zinc-700"
                        >
                          <ExternalLink className="h-3 w-3" />
                          {t.services.systemUninstall}
                        </button>
                        {svc.binary_path && (
                          <button
                            onClick={() => onRevealPath(svc.binary_path!)}
                            className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1 text-zinc-100 hover:bg-zinc-700"
                          >
                            <FolderOpen className="h-3 w-3" />
                            {t.services.openLocation}
                          </button>
                        )}
                        <button
                          onClick={() => onConfirmUninstallServiceId(null)}
                          className="rounded-md border border-zinc-800 px-2 py-1 text-zinc-400 hover:text-zinc-200"
                        >
                          {t.services.cancel}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
