import { RefreshCw } from "lucide-react";
import { OriginBadge } from "../components/Badges";
import { ServiceIcon } from "../components/ServiceIcon";
import { MESSAGES, type Locale } from "../i18n";
import { extractSemver, isPathInside, isSameVersion } from "../lib/version";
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
        <div className="rounded-xl border border-orange-500/30 bg-orange-500/10 p-4 text-xs text-orange-200">
          <div className="flex items-center justify-between font-medium">
            <span>
              {t.versions.phaseLabels[installProgress.phase]}:{" "}
              {installProgress.service_id} {installProgress.version}
            </span>
            {installProgress.phase === "downloading" &&
              installProgress.total_bytes && (
                <span>
                  {Math.round(
                    (installProgress.downloaded_bytes /
                      installProgress.total_bytes) *
                      100
                  )}
                  %
                </span>
              )}
          </div>
          {installProgress.phase === "downloading" &&
            installProgress.total_bytes && (
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-900">
                <div
                  className="h-full bg-orange-400 transition-all"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        (installProgress.downloaded_bytes /
                          installProgress.total_bytes) *
                          100
                      )
                    )}%`,
                  }}
                />
              </div>
            )}
        </div>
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
                  <td className="px-4 py-3 font-medium text-zinc-200">
                    <div className="flex items-center gap-2">
                      <ServiceIcon id={v.service_id} size="xs" />
                      <span>{v.service_id}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono text-zinc-300">
                    {v.version}
                  </td>
                  <td className="px-4 py-3 font-mono text-zinc-500">
                    {v.bin_dir}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      {v.is_default ? (
                        <span className="rounded border border-orange-500/30 bg-orange-500/15 px-2 py-0.5 text-[11px] font-medium text-orange-300">
                          {t.versions.defaultBadge}
                        </span>
                      ) : (
                        <button
                          onClick={() => onUseVersion(v)}
                          className="rounded-md border border-[var(--ox-input-border)] bg-[var(--ox-surface)] px-2.5 py-1 text-xs text-zinc-200 hover:bg-[var(--ox-hover)]"
                        >
                          {t.versions.setDefault}
                        </button>
                      )}
                      {(userEnv?.managed_paths ?? []).includes(v.bin_dir) ? (
                        <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                          {t.versions.inPathBadge}
                        </span>
                      ) : (
                        <button
                          onClick={() => onAddUserPath(v.bin_dir)}
                          className="rounded-md border border-[var(--ox-input-border)] bg-[var(--ox-surface)] px-2.5 py-1 text-xs text-zinc-200 hover:bg-[var(--ox-hover)]"
                        >
                          {t.settings.envAddPath}
                        </button>
                      )}
                      {confirmUninstallVersionKey ===
                      `${v.service_id}-${v.version}` ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => onUninstallVersion(v)}
                            className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-500"
                          >
                            {t.versions.confirmUninstall}
                          </button>
                          <button
                            onClick={() => onConfirmUninstallVersionKey(null)}
                            className="rounded-md border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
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
                          className="rounded-md border border-zinc-800 px-2.5 py-1 text-xs text-zinc-400 hover:border-red-500/40 hover:text-red-300"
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
                  const matchesExternal =
                    !rel.installed &&
                    Boolean(selectedExternalSemver) &&
                    isSameVersion(rel.version, selectedExternalSemver);
                  return (
                    <tr key={`${rel.service_id}-${rel.version}`}>
                      <td className="px-4 py-3 font-mono text-zinc-200">
                        <div className="inline-flex items-center gap-2">
                          <span>{rel.version}</span>
                          {matchesExternal && (
                            <span className="oxenv-badge-installed rounded-full border px-2 py-0.5 font-sans text-[10px] font-medium leading-none">
                              {t.versions.currentExternalBadge}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-zinc-400">
                        {rel.lts
                          ? t.versions.channelLts
                          : t.versions.channelStable}
                      </td>
                      <td className="px-4 py-3 text-zinc-500">
                        {rel.released_at ?? "-"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {rel.installed ? (
                          <span className="text-[11px] text-emerald-400">
                            {t.versions.installedBadge}
                          </span>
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
