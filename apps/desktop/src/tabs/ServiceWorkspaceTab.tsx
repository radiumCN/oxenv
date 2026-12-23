import { useEffect, useState } from "react";
import {
  Copy,
  ExternalLink,
  FolderOpen,
  Play,
  RefreshCw,
  RotateCw,
  Square,
  Trash2,
} from "lucide-react";
import { Badge, OriginBadge, StatusBadge } from "../components/Badges";
import { ConfigEditor } from "../components/ConfigEditor";
import { DatabaseManagerPanel } from "../components/DatabaseManagerPanel";
import { InstallProgressBanner } from "../components/InstallProgressBanner";
import { RedisBrowserPanel } from "../components/RedisBrowserPanel";
import { ServiceIcon } from "../components/ServiceIcon";
import { MESSAGES, type Locale } from "../i18n";
import { api } from "../lib/api";
import {
  extractSemver,
  isNewerVersion,
  isPathInside,
  isPrereleaseVersion,
  isSameVersion,
} from "../lib/version";
import type {
  AvailableRelease,
  BrewServiceStatus,
  DetectedService,
  InstalledVersion,
  InstallProgress,
  OxEnvSettings,
  UserEnvSnapshot,
} from "../types";

export type WorkspaceSubTab =
  | "service"
  | "versions"
  | "config"
  | "data"
  | "logs";

export function ServiceWorkspaceTab({
  service,
  subTab,
  onSelectSubTab,
  locale,
  serviceDesc,
  versions,
  userEnv,
  settings,
  supportedReleaseServices,
  installProgress,
  isBusy,
  onToggleEnabled,
  onToggleService,
  onRestartService,
  onOpenConfigDir,
  pgNeedsInit,
  onInitPostgres,
  onUninstallService,
  onOpenSystemApps,
  onRevealPath,
  onUseVersion,
  onAddUserPath,
  onUninstallVersion,
  onToggleAutoWriteEnv,
  onInstallRelease,
  onUpgradeRelease,
  onBrewAction,
  onRefreshManifest,
  onCopyText,
  onNotice,
  onError,
}: {
  service: DetectedService;
  subTab: WorkspaceSubTab;
  onSelectSubTab: (t: WorkspaceSubTab) => void;
  locale: Locale;
  serviceDesc: (svc: DetectedService) => string;
  versions: InstalledVersion[];
  userEnv: UserEnvSnapshot | null;
  settings: OxEnvSettings | null;
  supportedReleaseServices: string[];
  installProgress: InstallProgress | null;
  isBusy: (key: string) => boolean;
  onToggleEnabled: (svc: DetectedService) => void;
  onToggleService: (svc: DetectedService) => void;
  onRestartService: (svc: DetectedService) => void;
  onOpenConfigDir: (svcId: string) => void;
  pgNeedsInit?: boolean;
  onInitPostgres: (autoStart?: boolean) => void;
  onUninstallService: (svc: DetectedService) => void;
  onOpenSystemApps: () => void;
  onRevealPath: (path: string) => void;
  onUseVersion: (v: InstalledVersion) => void;
  onAddUserPath: (dir: string) => void;
  onUninstallVersion: (v: InstalledVersion) => void;
  onToggleAutoWriteEnv: (enabled: boolean) => void;
  onInstallRelease: (rel: AvailableRelease) => void;
  onUpgradeRelease: (rel: AvailableRelease, removeOld: boolean) => void;
  onBrewAction: (
    serviceId: string,
    action: "install" | "upgrade",
    targetVersion: string | null
  ) => void;
  onRefreshManifest: () => Promise<string[]>;
  onCopyText: (text: string) => void;
  onNotice: (msg: string | null) => void;
  onError: (msg: string | null) => void;
}) {
  const t = MESSAGES[locale];
  const tw = t.workspace;

  const [confirmUninstall, setConfirmUninstall] = useState(false);
  const [confirmUninstallVerKey, setConfirmUninstallVerKey] = useState<
    string | null
  >(null);
  const [releases, setReleases] = useState<AvailableRelease[]>([]);
  const [releasesLoading, setReleasesLoading] = useState(false);
  const [brewStatus, setBrewStatus] = useState<BrewServiceStatus | null>(null);
  const [brewLoading, setBrewLoading] = useState(false);
  const [removeOldOnUpgrade, setRemoveOldOnUpgrade] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [liveLogs, setLiveLogs] = useState(false);
  const [confirmClearLogs, setConfirmClearLogs] = useState(false);

  const serviceVersions = versions.filter((v) => v.service_id === service.id);
  const isStatefulDb = [
    "postgres",
    "mysql",
    "mariadb",
    "mongodb",
    "redis",
    "rabbitmq",
  ].includes(service.id);
  const isBinaryManaged =
    Boolean(service.binary_path) &&
    serviceVersions.some(
      (v) =>
        isPathInside(service.binary_path!, v.bin_dir) ||
        isPathInside(service.binary_path!, v.path)
    );
  const hasExternalActive =
    service.installed &&
    !isBinaryManaged &&
    (serviceVersions.length === 0 || !service.default_version);
  const externalSemver = hasExternalActive
    ? extractSemver(service.version)
    : null;
  const externalDisplayVer = hasExternalActive
    ? (externalSemver ?? service.version ?? t.status.installed)
    : null;
  const currentActiveVer =
    service.default_version ?? serviceVersions[0]?.version ?? externalSemver;
  const isExternalUpgradeOnly =
    !service.default_version &&
    serviceVersions.length === 0 &&
    Boolean(externalSemver);
  const currentIsPrerelease = isPrereleaseVersion(currentActiveVer);
  const upgradeCandidate =
    currentActiveVer && releases.length > 0
      ? releases.find(
          (r) =>
            !r.installed &&
            !isSameVersion(r.version, externalSemver) &&
            (currentIsPrerelease || !isPrereleaseVersion(r.version)) &&
            isNewerVersion(r.version, currentActiveVer)
        ) ?? null
      : null;
  const otherInstallTitle =
    installProgress && installProgress.service_id !== service.id
      ? locale === "zh"
        ? `正在安装 ${installProgress.service_id} ${installProgress.version}，完成后可操作`
        : `Installing ${installProgress.service_id} ${installProgress.version}; please wait`
      : undefined;
  const hasConfig = [
    "nginx",
    "caddy",
    "redis",
    "mysql",
    "mariadb",
    "mongodb",
  ].includes(service.id);
  const hasReleases = supportedReleaseServices.includes(service.id);

  useEffect(() => {
    setConfirmUninstall(false);
    setConfirmUninstallVerKey(null);
    setConfirmClearLogs(false);
    setBrewStatus(null);
  }, [service.id]);

  // Fetch downloadable releases for this service when the Versions sub-tab is active.
  useEffect(() => {
    if (subTab !== "versions" || !hasReleases) {
      setReleases([]);
      return;
    }
    let active = true;
    setReleasesLoading(true);
    api
      .listAvailableVersions(service.id, false, 12)
      .then((rows) => {
        if (active) setReleases(rows);
      })
      .catch((err) => {
        if (active) onError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (active) setReleasesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [subTab, service.id, hasReleases, versions, onError]);

  // On macOS, probe Homebrew formula status when a service has no manifest release for this platform.
  useEffect(() => {
    if (subTab !== "versions" || (hasReleases && (releasesLoading || releases.length > 0))) {
      return;
    }
    let active = true;
    setBrewLoading(true);
    api
      .getBrewServiceStatus(service.id)
      .then((st) => {
        if (active) setBrewStatus(st);
      })
      .catch(() => {
        if (active) setBrewStatus(null);
      })
      .finally(() => {
        if (active) setBrewLoading(false);
      });
    return () => {
      active = false;
    };
  }, [subTab, service.id, service.version, hasReleases, releasesLoading, releases.length]);

  // Load/stream logs when the Logs sub-tab is active.
  useEffect(() => {
    if (subTab !== "logs" || !service.is_daemon) return;
    let active = true;
    api
      .getServiceLogs(service.id, 120)
      .then((lines) => {
        if (active) setLogs(lines);
      })
      .catch((err) => {
        if (active) onError(err instanceof Error ? err.message : String(err));
      });
    let unlisten: (() => void) | undefined;
    if (liveLogs) {
      void api.startLogStream(service.id, 120);
      api
        .onLogLines((payload) => {
          if (active && payload.service_id === service.id) {
            setLogs(payload.lines);
          }
        })
        .then((fn) => {
          unlisten = fn;
        })
        .catch(() => {});
    }
    return () => {
      active = false;
      unlisten?.();
      if (liveLogs) {
        void api.stopLogStream();
      }
    };
  }, [subTab, service.id, service.is_daemon, liveLogs, onError]);

  const handleRefreshVersions = async () => {
    setReleasesLoading(true);
    onError(null);
    try {
      const updated = await onRefreshManifest();
      if (!updated.includes(service.id)) {
        setReleases([]);
        const st = await api.getBrewServiceStatus(service.id).catch(() => null);
        setBrewStatus(st);
        return;
      }
      const rows = await api.listAvailableVersions(service.id, false, 12, false);
      setReleases(rows);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setReleasesLoading(false);
    }
  };

  const handleClearLogs = async () => {
    if (!confirmClearLogs) {
      setConfirmClearLogs(true);
      window.setTimeout(() => setConfirmClearLogs(false), 3000);
      return;
    }
    setConfirmClearLogs(false);
    try {
      await api.clearServiceLogs(service.id);
      setLogs([]);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    }
  };

  const isSqlDb =
    service.id === "mysql" ||
    service.id === "mariadb" ||
    service.id === "postgres";
  const isRedis = service.id === "redis";

  const tabs: { id: WorkspaceSubTab; label: string; show: boolean }[] = [
    { id: "service", label: tw.tabService, show: true },
    {
      id: "data",
      label: isRedis ? tw.tabDataRedis : tw.tabData,
      show: isSqlDb || isRedis,
    },
    { id: "versions", label: tw.tabVersions, show: true },
    { id: "config", label: tw.tabConfig, show: hasConfig },
    { id: "logs", label: tw.tabLogs, show: service.is_daemon },
  ];

  return (
    <div
      className={
        subTab === "data"
          ? "flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden"
          : "space-y-4"
      }
    >
      {/* Hide hero card on `data` tab so the full-height SQL/Redis workbench gets maximum space */}
      <div
        className={
          subTab === "data" ? "shrink-0 space-y-2" : "max-w-5xl space-y-4"
        }
      >
        {subTab !== "data" && (
        <div className="oxenv-card flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <ServiceIcon id={service.id} size="md" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-[15px] font-semibold tracking-tight text-zinc-100">
                  {service.name}
                </span>
                {service.version && (
                  <Badge tone="neutral" size="xs" mono className="max-w-[260px] truncate">
                    {service.version}
                  </Badge>
                )}
                <OriginBadge origin={service.origin} locale={locale} />
                <StatusBadge status={service.status} locale={locale} />
              </div>
              <div className="mt-0.5 truncate text-xs text-zinc-400">
                {serviceDesc(service)}
              </div>
            </div>
          </div>

          {service.is_daemon && service.installed && (
            <div className="flex shrink-0 items-center gap-2">
              {service.managed_pid && (
                <button
                  onClick={() => onRestartService(service)}
                  disabled={isBusy(`svc:${service.id}:restart`)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-zinc-800/90 px-3 text-xs font-medium text-zinc-100 transition-colors hover:bg-zinc-700 disabled:opacity-60"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  {t.services.restart}
                </button>
              )}
              <button
                onClick={() => onToggleService(service)}
                disabled={
                  service.origin === "external" ||
                  isBusy(`svc:${service.id}:toggle`)
                }
                title={
                  service.origin === "external"
                    ? t.services.externalTooltip
                    : undefined
                }
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-orange-500 px-3.5 text-xs font-medium text-zinc-950 transition-colors hover:bg-orange-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {service.managed_pid ? (
                  <>
                    <Square className="h-3.5 w-3.5" />
                    {t.services.stop}
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" />
                    {t.services.start}
                  </>
                )}
              </button>
            </div>
          )}
        </div>
        )}

        {/* Crisp bottom-border underline tabs (distinct from Toolbox pill bar) */}
        <div className="flex items-center gap-5 border-b border-[var(--ox-divider)] px-1">
          {tabs
            .filter((item) => item.show)
            .map((item) => (
              <button
                key={item.id}
                onClick={() => onSelectSubTab(item.id)}
                className={`relative -mb-px pb-2.5 text-xs font-medium transition-colors ${
                  subTab === item.id
                    ? "border-b-2 border-[var(--ox-active-bar)] text-zinc-100"
                    : "border-b-2 border-transparent text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {item.label}
              </button>
            ))}
        </div>
      </div>

      <div
        key={`${service.id}:${subTab}`}
        className={`oxenv-panel-enter ${
          subTab === "data" ? "flex min-h-0 flex-1 flex-col overflow-hidden" : ""
        }`}
      >
      {subTab === "service" && (
        <div className="max-w-5xl space-y-4">
          {installProgress && installProgress.service_id === service.id && (
            <InstallProgressBanner progress={installProgress} locale={locale} />
          )}
          <section className="oxenv-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 space-y-1.5 font-mono text-xs text-zinc-400">
                <div className="flex flex-wrap items-center gap-2 font-sans">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                    {t.categories[service.category]}
                  </span>
                  <span className="text-zinc-600">·</span>
                  <span className="font-mono text-xs text-zinc-300">
                    {service.version ??
                      (service.installed
                        ? t.status.installed
                        : t.services.notDetected)}
                  </span>
                </div>
                {service.binary_path && (
                  <div className="flex items-center gap-2">
                    <span className="truncate text-zinc-500">
                      {service.binary_path}
                    </span>
                    <button
                      onClick={() => onRevealPath(service.binary_path!)}
                      className="shrink-0 rounded-md border border-[var(--ox-surface-border)] bg-zinc-950/60 px-2 py-0.5 font-sans text-[11px] text-zinc-300 transition-colors hover:text-zinc-100"
                    >
                      {t.services.openLocation}
                    </button>
                  </div>
                )}
                {service.port && (
                  <div className="text-zinc-500">
                    Port: :{service.port}
                    {service.owner_pid ? ` · PID ${service.owner_pid}` : ""}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(isSqlDb || isRedis) && service.status === "running" && (
                  <button
                    type="button"
                    onClick={() => onSelectSubTab("data")}
                    className="oxenv-btn-quiet"
                  >
                    {isRedis ? tw.tabDataRedis : tw.tabData} →
                  </button>
                )}
                {service.is_daemon && (
                  <>
                    <button
                      onClick={() => onToggleEnabled(service)}
                      disabled={isBusy(`svc:${service.id}:enable`)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-60 ${
                        service.enabled
                          ? "border-orange-500/40 bg-orange-500/15 text-orange-300"
                          : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {service.enabled ? t.services.enabled : t.services.enable}
                    </button>
                    {service.installed && service.managed_pid && (
                      <button
                        onClick={() => onRestartService(service)}
                        disabled={isBusy(`svc:${service.id}:restart`)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ox-input-border)] bg-[var(--ox-surface)] px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-[var(--ox-hover)] disabled:opacity-60"
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                        {t.services.restart}
                      </button>
                    )}
                    {service.installed && (
                      <button
                        onClick={() => onToggleService(service)}
                        disabled={
                          service.origin === "external" ||
                          isBusy(`svc:${service.id}:toggle`)
                        }
                        title={
                          service.origin === "external"
                            ? t.services.externalTooltip
                            : undefined
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3.5 py-1.5 text-xs font-medium text-zinc-950 hover:bg-orange-400 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {service.managed_pid ? (
                          <>
                            <Square className="h-3.5 w-3.5" />
                            {t.services.stop}
                          </>
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5" />
                            {t.services.start}
                          </>
                        )}
                      </button>
                    )}
                    {service.installed && (
                      <button
                        onClick={() => onOpenConfigDir(service.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ox-input-border)] bg-[var(--ox-surface)] px-3 py-1.5 text-xs text-zinc-200 hover:bg-[var(--ox-hover)]"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                        {t.services.openConfig}
                      </button>
                    )}
                    {service.id === "postgres" && service.installed && (
                      <button
                        onClick={() => onInitPostgres(false)}
                        disabled={isBusy("svc:postgres:initdb")}
                        className="rounded-lg border border-[var(--ox-input-border)] bg-[var(--ox-surface)] px-3 py-1.5 text-xs text-zinc-200 hover:bg-[var(--ox-hover)] disabled:opacity-60"
                      >
                        {t.services.initDb}
                      </button>
                    )}
                  </>
                )}

                {service.installed && (
                  <button
                    onClick={() => setConfirmUninstall((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-400 hover:border-red-500/40 hover:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t.services.uninstall}
                  </button>
                )}
              </div>
            </div>

            {confirmUninstall && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/25 bg-red-950/20 px-3 py-2 text-xs">
                {service.default_version ? (
                  <>
                    <span className="text-red-200">
                      {t.services.confirmUninstallManaged(
                        service.name,
                        service.default_version
                      )}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => onUninstallService(service)}
                        className="rounded-md bg-red-600 px-2.5 py-1 font-medium text-white hover:bg-red-500"
                      >
                        {t.services.confirmUninstall}
                      </button>
                      <button
                        onClick={() => setConfirmUninstall(false)}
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
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={onOpenSystemApps}
                        className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1 text-zinc-100 hover:bg-zinc-700"
                      >
                        <ExternalLink className="h-3 w-3" />
                        {t.services.systemUninstall}
                      </button>
                      <button
                        onClick={() => setConfirmUninstall(false)}
                        className="rounded-md border border-zinc-800 px-2 py-1 text-zinc-400 hover:text-zinc-200"
                      >
                        {t.services.cancel}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </section>

          {service.id === "postgres" && pgNeedsInit && !service.managed_pid && (
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
              <div className="min-w-0 space-y-1">
                <div className="text-sm font-medium text-amber-200">
                  {t.services.pgInitRequiredTitle}
                </div>
                <div className="text-xs text-zinc-300">
                  {t.services.pgInitRequiredDesc}
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSelectSubTab("data")}
                  className="oxenv-btn-quiet"
                >
                  {t.services.pgInitSetPassword}
                </button>
                <button
                  type="button"
                  disabled={isBusy("svc:postgres:initdb")}
                  onClick={() => onInitPostgres(true)}
                  className="rounded-lg bg-orange-500 px-3.5 py-1.5 text-xs font-medium text-zinc-950 hover:bg-orange-400 disabled:opacity-50"
                >
                  {t.services.pgInitAndStart}
                </button>
              </div>
            </section>
          )}
        </div>
      )}

      {subTab === "versions" && (
        <div className="space-y-5">
          {installProgress && installProgress.service_id === service.id && (
            <InstallProgressBanner progress={installProgress} locale={locale} />
          )}
          {upgradeCandidate && currentActiveVer && (
            <section className="flex flex-col gap-3 rounded-xl border border-orange-500/30 bg-orange-500/10 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-orange-200">
                    <span>{tw.upgradeAvailable(upgradeCandidate.version)}</span>
                    <Badge tone="neutral" mono>
                      {tw.upgradeCurrent(
                        currentActiveVer,
                        isExternalUpgradeOnly
                      )}
                    </Badge>
                  </div>
                  {isExternalUpgradeOnly ? (
                    <div className="mt-1 text-xs text-zinc-400">
                      {tw.upgradeExternalNote}
                    </div>
                  ) : (
                    <>
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-zinc-300">
                        <label className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={removeOldOnUpgrade}
                            onChange={(e) =>
                              setRemoveOldOnUpgrade(e.target.checked)
                            }
                            className="accent-orange-500"
                          />
                          {tw.upgradeRemoveOld}
                        </label>
                      </div>
                      {isStatefulDb && (
                        <div className="mt-1 text-[11px] text-amber-300/90">
                          {tw.upgradeDbMajorNote}
                        </div>
                      )}
                    </>
                  )}
                </div>
                <button
                  type="button"
                  disabled={installProgress !== null}
                  title={otherInstallTitle}
                  onClick={() =>
                    isExternalUpgradeOnly
                      ? onInstallRelease(upgradeCandidate)
                      : onUpgradeRelease(upgradeCandidate, removeOldOnUpgrade)
                  }
                  className="shrink-0 rounded-lg bg-orange-500 px-3.5 py-1.5 text-xs font-medium text-zinc-950 hover:bg-orange-400 disabled:opacity-40"
                >
                  {tw.upgradeBtn(upgradeCandidate.version)}
                </button>
              </div>
            </section>
          )}

          <section className="overflow-hidden oxenv-card">
            <div className="border-b border-[var(--ox-divider)] px-4 py-3 text-sm font-medium">
              {t.versions.installedLocal}
            </div>
            {serviceVersions.length === 0 && !hasExternalActive ? (
              <div className="p-6 text-center text-xs text-zinc-500">
                {t.versions.emptyLocal}{" "}
                <code className="text-zinc-300">
                  OXENV_HOME/apps/{service.id}
                </code>
              </div>
            ) : (
              <>
                <table className="w-full text-left text-xs">
                  <tbody className="divide-y divide-[var(--ox-divider)]">
                    {serviceVersions.map((v) => {
                      const key = `${v.service_id}-${v.version}`;
                      return (
                        <tr key={key}>
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-zinc-200">
                            <div className="inline-flex items-center gap-2 whitespace-nowrap">
                              <span>{v.version}</span>
                              <OriginBadge origin="managed" locale={locale} />
                            </div>
                          </td>
                          <td
                            className="max-w-[360px] truncate px-4 py-3 font-mono text-zinc-500"
                            title={v.bin_dir}
                          >
                            {v.bin_dir}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-2 whitespace-nowrap">
                              {v.is_default ? (
                                <Badge tone="accent">
                                  {t.versions.defaultBadge}
                                </Badge>
                              ) : (
                                <button
                                  onClick={() => onUseVersion(v)}
                                  className="shrink-0 whitespace-nowrap rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-zinc-200 hover:bg-zinc-700"
                                >
                                  {t.versions.setDefault}
                                </button>
                              )}
                              {(userEnv?.managed_paths ?? []).includes(
                                v.bin_dir
                              ) ? (
                                <Badge tone="success">
                                  {t.versions.inPathBadge}
                                </Badge>
                              ) : (
                                <button
                                  onClick={() => onAddUserPath(v.bin_dir)}
                                  className="shrink-0 whitespace-nowrap rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-zinc-200 hover:bg-zinc-700"
                                >
                                  {t.settings.envAddPath}
                                </button>
                              )}
                              {confirmUninstallVerKey === key ? (
                                <div className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
                                  <button
                                    onClick={() => onUninstallVersion(v)}
                                    className="shrink-0 whitespace-nowrap rounded-md bg-red-600 px-2.5 py-1 font-medium text-white hover:bg-red-500"
                                  >
                                    {t.versions.confirmUninstall}
                                  </button>
                                  <button
                                    onClick={() =>
                                      setConfirmUninstallVerKey(null)
                                    }
                                    className="shrink-0 whitespace-nowrap rounded-md border border-zinc-700 px-2 py-1 text-zinc-300 hover:bg-zinc-800"
                                  >
                                    {t.versions.cancel}
                                  </button>
                                </div>
                              ) : (
                                <button
                                  onClick={() => setConfirmUninstallVerKey(key)}
                                  className="shrink-0 whitespace-nowrap rounded-md border border-zinc-800 px-2.5 py-1 text-zinc-400 hover:border-red-500/40 hover:text-red-300"
                                >
                                  {t.versions.uninstall}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {hasExternalActive && (
                      <tr key="external-detected">
                        <td className="max-w-[320px] px-4 py-3 font-mono text-zinc-100">
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className="truncate font-semibold"
                              title={externalDisplayVer ?? undefined}
                            >
                              {externalDisplayVer}
                            </span>
                            <OriginBadge origin="external" locale={locale} />
                            <Badge tone="soft">{t.versions.currentBadge}</Badge>
                          </div>
                        </td>
                        <td
                          className="max-w-[360px] truncate px-4 py-3 font-mono text-zinc-500"
                          title={service.version ?? undefined}
                        >
                          {service.binary_path ?? service.version ?? "-"}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          {service.binary_path && (
                            <button
                              type="button"
                              onClick={() => onRevealPath(service.binary_path!)}
                              className="oxenv-btn-quiet whitespace-nowrap"
                            >
                              {t.services.openLocation}
                            </button>
                          )}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
                {serviceVersions.length === 0 && hasExternalActive && (
                  <div className="border-t border-[var(--ox-divider)] px-4 py-2.5 text-[11px] text-zinc-500">
                    {t.versions.externalNote}
                  </div>
                )}
              </>
            )}
          </section>

          <section className="overflow-hidden oxenv-card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ox-divider)] px-4 py-3">
              <span className="text-sm font-medium">
                {t.versions.availableReleases}
              </span>
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={settings?.auto_write_env ?? true}
                    onChange={(e) => onToggleAutoWriteEnv(e.target.checked)}
                    className="accent-orange-500"
                  />
                  {t.versions.autoEnvInstall}
                </label>
                <button
                  type="button"
                  onClick={() => void handleRefreshVersions()}
                  disabled={releasesLoading}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--ox-input-border)] bg-[var(--ox-surface)] px-2.5 py-1 text-xs text-zinc-200 hover:bg-[var(--ox-hover)] disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${releasesLoading ? "animate-spin" : ""}`}
                  />
                  {t.refresh}
                </button>
              </div>
            </div>
            {!hasReleases || (!releasesLoading && releases.length === 0) ? (
              brewLoading ? (
                <div className="p-6 text-center text-xs text-zinc-500">
                  {t.loading}
                </div>
              ) : brewStatus?.available && brewStatus.formula ? (
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 text-xs">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="warning">{tw.brewFallbackTitle}</Badge>
                      <span className="font-mono text-zinc-300">
                        {tw.brewFormulaLabel(brewStatus.formula)}
                      </span>
                    </div>
                    <div className="text-zinc-400">
                      {brewStatus.installed_version && brewStatus.latest_version
                        ? tw.brewCurrentLatest(
                            brewStatus.installed_version,
                            brewStatus.latest_version
                          )
                        : brewStatus.latest_version
                          ? tw.brewLatestOnly(brewStatus.latest_version)
                          : brewStatus.installed_version
                            ? tw.brewInstalledOnly(brewStatus.installed_version)
                            : tw.noVersionsForService(service.name)}
                    </div>
                  </div>
                  {brewStatus.installed_version ? (
                    brewStatus.outdated ? (
                      <button
                        type="button"
                        disabled={installProgress !== null}
                        title={otherInstallTitle}
                        onClick={() =>
                          onBrewAction(
                            service.id,
                            "upgrade",
                            brewStatus.latest_version
                          )
                        }
                        className="shrink-0 whitespace-nowrap rounded-lg bg-orange-500 px-3.5 py-1.5 text-xs font-medium text-zinc-950 hover:bg-orange-400 disabled:opacity-40"
                      >
                        {tw.brewUpgradeBtn(brewStatus.latest_version)}
                      </button>
                    ) : (
                      <Badge tone="success">{tw.brewUpToDate}</Badge>
                    )
                  ) : (
                    <button
                      type="button"
                      disabled={installProgress !== null}
                      title={otherInstallTitle}
                      onClick={() =>
                        onBrewAction(
                          service.id,
                          "install",
                          brewStatus.latest_version
                        )
                      }
                      className="oxenv-btn-quiet shrink-0 whitespace-nowrap"
                    >
                      {tw.brewInstallBtn(brewStatus.latest_version)}
                    </button>
                  )}
                </div>
              ) : (
                <div className="p-6 text-center text-xs text-zinc-500">
                  {tw.noVersionsForService(service.name)}
                </div>
              )
            ) : releasesLoading ? (
              <div className="p-6 text-center text-xs text-zinc-500">
                {t.loading}
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <tbody className="divide-y divide-[var(--ox-divider)]">
                  {releases.map((rel) => {
                    const isManagedInstalled =
                      rel.installed ||
                      serviceVersions.some((v) => v.version === rel.version);
                    const matchesExternal =
                      !isManagedInstalled &&
                      Boolean(externalSemver) &&
                      isSameVersion(rel.version, externalSemver);
                    const isPre = isPrereleaseVersion(rel.version);
                    return (
                      <tr key={`${rel.service_id}-${rel.version}`}>
                        <td className="px-4 py-3 font-mono text-zinc-200">
                          <div className="inline-flex items-center gap-2">
                            <span>{rel.version}</span>
                            {matchesExternal && (
                              <Badge tone="soft">
                                {t.versions.currentExternalBadge}
                              </Badge>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-zinc-400">
                          {rel.lts ? (
                            <Badge tone="success">
                              {t.versions.channelLts}
                            </Badge>
                          ) : isPre ? (
                            <Badge tone="warning">
                              {t.versions.channelPrerelease}
                            </Badge>
                          ) : (
                            <Badge tone="neutral">
                              {t.versions.channelStable}
                            </Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 text-zinc-500">
                          {rel.released_at ?? "-"}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {isManagedInstalled ? (
                            <Badge tone="success" dot>
                              {t.versions.installedBadge}
                            </Badge>
                          ) : matchesExternal ? (
                            <button
                              onClick={() => onInstallRelease(rel)}
                              disabled={installProgress !== null}
                              title={otherInstallTitle}
                              className="oxenv-btn-quiet"
                            >
                              {t.versions.installManaged}
                            </button>
                          ) : (
                            <button
                              onClick={() => onInstallRelease(rel)}
                              disabled={installProgress !== null}
                              title={otherInstallTitle}
                              className="oxenv-btn-quiet"
                            >
                              {t.versions.install}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </section>
        </div>
      )}

      {subTab === "config" && (
        <ConfigEditor
          serviceId={service.id}
          serviceName={service.name}
          locale={locale}
          onNotice={onNotice}
          onError={onError}
          onOpenConfigDir={onOpenConfigDir}
        />
      )}

      {subTab === "data" && isSqlDb && (
        <DatabaseManagerPanel
          serviceId={service.id as "mysql" | "mariadb" | "postgres"}
          defaultPort={service.port ?? (service.id === "postgres" ? 5432 : 3306)}
          locale={locale}
          onNotice={onNotice}
          onError={onError}
        />
      )}

      {subTab === "data" && isRedis && (
        <RedisBrowserPanel
          defaultPort={service.port ?? 6379}
          locale={locale}
          onNotice={onNotice}
          onError={onError}
        />
      )}

      {subTab === "logs" && (
        <div className="space-y-3">
          {!service.is_daemon ? (
            <div className="oxenv-card p-8 text-center text-xs text-zinc-400">
              {tw.noLogsForService(service.name)}
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={liveLogs}
                    onChange={(e) => setLiveLogs(e.target.checked)}
                    className="accent-orange-500"
                  />
                  {t.logs.liveStream}
                </label>
                <div className="ml-auto flex items-center gap-2">
                  <button
                    onClick={() => onCopyText(logs.join("\n"))}
                    disabled={logs.length === 0}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--ox-input-border)] bg-[var(--ox-surface)] px-2.5 py-1 text-xs text-zinc-200 hover:bg-[var(--ox-hover)] disabled:opacity-40"
                  >
                    <Copy className="h-3 w-3" />
                    {t.logs.copyLogs}
                  </button>
                  <button
                    onClick={() => void api.openLogsDir()}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--ox-input-border)] bg-[var(--ox-surface)] px-2.5 py-1 text-xs text-zinc-200 hover:bg-[var(--ox-hover)]"
                  >
                    <FolderOpen className="h-3 w-3" />
                    {t.logs.openFolder}
                  </button>
                  <button
                    onClick={() => void handleClearLogs()}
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
              <pre className="oxenv-scroll min-h-[340px] overflow-x-auto rounded-xl border border-[var(--ox-surface-border)] bg-zinc-950 p-4 font-mono text-xs leading-relaxed text-zinc-300">
                {logs.length > 0
                  ? logs.join("\n")
                  : t.logs.emptyLogs(service.id)}
              </pre>
            </>
          )}
        </div>
      )}
      </div>
    </div>
  );
}
