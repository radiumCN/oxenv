import { RefreshCw } from "lucide-react";
import { Badge, OriginBadge } from "../components/Badges";
import { InstallProgressBanner } from "../components/InstallProgressBanner";
import { ServiceIcon } from "../components/ServiceIcon";
import { MESSAGES, type Locale } from "../i18n";
import {
  extractSemver,
  isPathInside,
  isPrereleaseVersion,
  isSameVersion,
} from "../lib/version";
import type {
  AvailableRelease,
  DetectedService,
  InstalledVersion,
  InstallProgress,
  OxEnvSettings,
  UserEnvSnapshot,
} from "../types";

export function VersionsTab({
  locale,
  installProgress,
  versions,
  services,
  userEnv,
  settings,
  supportedReleaseServices,
  releaseService,
  ltsOnly,
  available,
  availableLoading,
  confirmUninstallVersionKey,
  onConfirmUninstallVersionKey,
  onUseVersion,
  onAddUserPath,
  onUninstallVersion,
  onToggleAutoWriteEnv,
  onSelectReleaseService,
  onToggleLtsOnly,
  onInstallRelease,
  onRefreshManifest,
}: {
  locale: Locale;
  installProgress: InstallProgress | null;
  versions: InstalledVersion[];
  services: DetectedService[];
  userEnv: UserEnvSnapshot | null;
  settings: OxEnvSettings | null;
  supportedReleaseServices: string[];
  releaseService: string;
  ltsOnly: boolean;
  available: AvailableRelease[];
  availableLoading: boolean;
  confirmUninstallVersionKey: string | null;
  onConfirmUninstallVersionKey: (key: string | null) => void;
  onUseVersion: (v: InstalledVersion) => void;
  onAddUserPath: (dir: string) => void;
  onUninstallVersion: (v: InstalledVersion) => void;
  onToggleAutoWriteEnv: (enabled: boolean) => void;
  onSelectReleaseService: (svc: string) => void;
  onToggleLtsOnly: (val: boolean) => void;
  onInstallRelease: (rel: AvailableRelease) => void;
  onRefreshManifest: () => void;
}) {
  const t = MESSAGES[locale];
  const selectedSvc = services.find((s) => s.id === releaseService) ?? null;
  const selectedManagedVersions = versions.filter(
    (v) => v.service_id === releaseService
  );
  const selectedBinaryManaged =
    Boolean(selectedSvc?.binary_path) &&
    selectedManagedVersions.some(
      (v) =>
        isPathInside(selectedSvc!.binary_path!, v.bin_dir) ||
        isPathInside(selectedSvc!.binary_path!, v.path)
    );
  const selectedExternalActive =
    Boolean(selectedSvc?.installed) &&
    !selectedBinaryManaged &&
    (selectedManagedVersions.length === 0 || !selectedSvc?.default_version);
  const selectedExternalSemver = selectedExternalActive
    ? extractSemver(selectedSvc?.version)
    : null;
  const selectedDisplayVer =
    selectedSvc?.default_version ??
    selectedManagedVersions[0]?.version ??
    selectedExternalSemver ??
    (selectedSvc?.installed ? selectedSvc.version : null);
  return (
    <div className="space-y-6">
      {installProgress && (
        <InstallProgressBanner progress={installProgress} locale={locale} />
      )}

      <section className="overflow-hidden oxenv-card">
        <div className="border-b border-[var(--ox-divider)] px-4 py-3 text-sm font-medium">
          {t.versions.installedLocal}
        </div>
        {versions.length === 0 ? (
          <div className="p-6 text-center text-xs text-zinc-500">
            {t.versions.emptyLocal}{" "}
            <code className="text-zinc-300">OXENV_HOME/apps</code>
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--ox-divider)] text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">
                  {t.versions.colService}
                </th>
                <th className="px-4 py-3 font-medium">
                  {t.versions.colVersion}
                </th>
                <th className="px-4 py-3 font-medium">
                  {t.versions.colBinDir}
                </th>
                <th className="px-4 py-3 text-right font-medium">
                  {t.versions.colAction}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ox-divider)]">
              {versions.map((v) => (
                <tr key={`${v.service_id}-${v.version}`}>
                  <td className="whitespace-nowrap px-4 py-3 font-medium text-zinc-200">
                    <div className="flex items-center gap-2 whitespace-nowrap">
                      <ServiceIcon id={v.service_id} size="xs" />
                      <span>{v.service_id}</span>
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-zinc-300">
                    {v.version}
                  </td>
                  <td
                    className="max-w-[320px] truncate px-4 py-3 font-mono text-zinc-500"
                    title={v.bin_dir}
                  >
                    {v.bin_dir}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2 whitespace-nowrap">
                      {v.is_default ? (
                        <Badge tone="accent">{t.versions.defaultBadge}</Badge>
                      ) : (
                        <button
                          onClick={() => onUseVersion(v)}
                          className="shrink-0 whitespace-nowrap rounded-md border border-[var(--ox-input-border)] bg-[var(--ox-surface)] px-2.5 py-1 text-xs text-zinc-200 hover:bg-[var(--ox-hover)]"
                        >
                          {t.versions.setDefault}
                        </button>
                      )}
                      {(userEnv?.managed_paths ?? []).includes(v.bin_dir) ? (
                        <Badge tone="success">{t.versions.inPathBadge}</Badge>
                      ) : (
                        <button
                          onClick={() => onAddUserPath(v.bin_dir)}
                          className="shrink-0 whitespace-nowrap rounded-md border border-[var(--ox-input-border)] bg-[var(--ox-surface)] px-2.5 py-1 text-xs text-zinc-200 hover:bg-[var(--ox-hover)]"
                        >
                          {t.settings.envAddPath}
                        </button>
                      )}
                      {confirmUninstallVersionKey ===
                      `${v.service_id}-${v.version}` ? (
                        <div className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
                          <button
                            onClick={() => onUninstallVersion(v)}
                            className="shrink-0 whitespace-nowrap rounded-md bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-500"
                          >
                            {t.versions.confirmUninstall}
                          </button>
                          <button
                            onClick={() => onConfirmUninstallVersionKey(null)}
                            className="shrink-0 whitespace-nowrap rounded-md border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
                          >
                            {t.versions.cancel}
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() =>
                            onConfirmUninstallVersionKey(
                              `${v.service_id}-${v.version}`
                            )
                          }
                          className="shrink-0 whitespace-nowrap rounded-md border border-zinc-800 px-2.5 py-1 text-xs text-zinc-400 hover:border-red-500/40 hover:text-red-300"
                        >
                          {t.versions.uninstall}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="overflow-hidden oxenv-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ox-divider)] px-4 py-3">
          <div className="flex flex-wrap items-center gap-4">
            <div className="text-sm font-medium">
              {t.versions.availableReleases}
            </div>
            <label className="inline-flex items-center gap-1.5 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={settings?.auto_write_env ?? true}
                onChange={(e) => onToggleAutoWriteEnv(e.target.checked)}
                className="accent-orange-500"
              />
              {t.versions.autoEnvInstall}
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {supportedReleaseServices.map((svc) => {
              const label =
                services.find((item) => item.id === svc)?.name ??
                svc.charAt(0).toUpperCase() + svc.slice(1);
              return (
                <button
                  key={svc}
                  onClick={() => onSelectReleaseService(svc)}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 font-medium transition-colors ${
                    releaseService === svc
                      ? "border-[var(--ox-input-border)] bg-zinc-800 text-zinc-100 shadow-sm"
                      : "border-transparent bg-transparent text-zinc-400 hover:bg-[var(--ox-hover)] hover:text-zinc-100"
                  }`}
                >
                  <ServiceIcon id={svc} size="xs" variant="plain" />
                  {label}
                </button>
              );
            })}
            <label
              className={`ml-2 inline-flex min-w-[4.5rem] items-center gap-1.5 text-zinc-400 ${
                releaseService === "node"
                  ? "visible"
                  : "invisible pointer-events-none"
              }`}
            >
              <input
                type="checkbox"
                checked={ltsOnly}
                onChange={(e) => onToggleLtsOnly(e.target.checked)}
                className="accent-orange-500"
              />
              {t.versions.ltsOnly}
            </label>
            <button
              type="button"
              onClick={onRefreshManifest}
              disabled={availableLoading}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--ox-input-border)] bg-[var(--ox-surface)] px-2.5 py-1 text-xs text-zinc-200 hover:bg-[var(--ox-hover)] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3 w-3 ${availableLoading ? "animate-spin" : ""}`}
              />
              {t.refresh}
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ox-divider)] bg-zinc-950/40 px-4 py-2 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <span className="text-zinc-500">
              {t.versions.currentInstalledLabel}
            </span>
            {selectedDisplayVer ? (
              <>
                <span className="font-mono font-medium text-zinc-100">
                  {selectedDisplayVer}
                </span>
                <OriginBadge
                  origin={selectedExternalActive ? "external" : "managed"}
                  locale={locale}
                />
                {selectedSvc?.binary_path && (
                  <span
                    className="hidden truncate font-mono text-[11px] text-zinc-500 sm:inline"
                    title={selectedSvc.version ?? undefined}
                  >
                    {selectedSvc.binary_path}
                  </span>
                )}
              </>
            ) : (
              <span className="text-zinc-500">
                {t.versions.notInstalledLabel}
              </span>
            )}
          </div>
        </div>
        <div className="oxenv-scroll min-h-[320px] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--ox-divider)] text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">
                  {t.versions.colVersion}
                </th>
                <th className="px-4 py-3 font-medium">
                  {t.versions.colChannel}
                </th>
                <th className="px-4 py-3 font-medium">
                  {t.versions.colReleased}
                </th>
                <th className="px-4 py-3 text-right font-medium">
                  {t.versions.colAction}
                </th>
              </tr>
            </thead>
            <tbody
              className={`divide-y divide-[var(--ox-divider)] transition-opacity duration-150 ${
                availableLoading && available.length > 0
                  ? "opacity-50"
                  : "opacity-100"
              }`}
            >
              {availableLoading && available.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-12 text-center text-zinc-500"
                  >
                    {t.loading}
                  </td>
                </tr>
              ) : available.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-12 text-center text-zinc-500"
                  >
                    -
                  </td>
                </tr>
              ) : (
                available.map((rel) => {
                  const isManagedInstalled =
                    rel.installed ||
                    versions.some(
                      (v) =>
                        v.service_id === rel.service_id &&
                        v.version === rel.version
                    );
                  const matchesExternal =
                    !isManagedInstalled &&
                    Boolean(selectedExternalSemver) &&
                    isSameVersion(rel.version, selectedExternalSemver);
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
                          <Badge tone="success">{t.versions.channelLts}</Badge>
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
                        ) : (
                          <button
                            onClick={() => onInstallRelease(rel)}
                            disabled={installProgress !== null}
                            className="oxenv-btn-quiet"
                          >
                            {matchesExternal
                              ? t.versions.installManaged
                              : t.versions.install}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
