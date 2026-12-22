import { useState } from "react";
import { Download, ExternalLink, FolderOpen, Monitor, Moon, Sun } from "lucide-react";
import { ServiceIcon } from "../components/ServiceIcon";
import { Switch } from "../components/Switch";
import type { ThemeMode } from "../lib/theme";
import { MESSAGES, type Locale } from "../i18n";
import type {
  DetectedService,
  HostSummary,
  InstallProgress,
  OxEnvSettings,
  ServiceCategory,
  UpdateInfo,
  UserEnvSnapshot,
} from "../types";

type SettingsSubTab = "general" | "modules" | "env" | "backup" | "about";

const CATEGORY_ORDER: ServiceCategory[] = [
  "web_server",
  "runtime",
  "database",
  "cache",
  "queue",
  "tool",
];

export function SettingsTab({
  locale,
  onSetLocale,
  themeMode,
  onSetThemeMode,
  services,
  visibleModuleIds,
  onToggleModuleVisible,
  onToggleCategoryVisible,
  settings,
  summary,
  appVersion,
  autostartEnabled,
  onToggleAutostart,
  manifestInput,
  onManifestInputChange,
  onSaveManifestUrl,
  onToggleAutoWriteEnv,
  userEnv,
  envKeyInput,
  envValInput,
  envPathInput,
  onEnvKeyChange,
  onEnvValChange,
  onEnvPathChange,
  onSaveUserEnv,
  onRemoveUserEnv,
  onAddUserPath,
  onRemoveUserPath,
  updateInfo,
  updateProgress,
  downloadedInstallerPath,
  checkingUpdate,
  onCheckUpdate,
  onDownloadUpdate,
  onRevealPath,
  onOpenExternalUrl,
  backupJson,
  onBackupJsonChange,
  onExportBackup,
  onImportBackup,
  onCleanCache,
  isBusy,
}: {
  locale: Locale;
  onSetLocale: (lang: Locale) => void;
  themeMode: ThemeMode;
  onSetThemeMode: (mode: ThemeMode) => void;
  services: DetectedService[];
  visibleModuleIds: Set<string>;
  onToggleModuleVisible: (serviceId: string) => void;
  onToggleCategoryVisible: (category: ServiceCategory, show: boolean) => void;
  settings: OxEnvSettings | null;
  summary: HostSummary | null;
  appVersion: string;
  autostartEnabled: boolean;
  onToggleAutostart: (enabled: boolean) => void;
  manifestInput: string;
  onManifestInputChange: (val: string) => void;
  onSaveManifestUrl: (e: React.FormEvent) => void;
  onToggleAutoWriteEnv: (enabled: boolean) => void;
  userEnv: UserEnvSnapshot | null;
  envKeyInput: string;
  envValInput: string;
  envPathInput: string;
  onEnvKeyChange: (val: string) => void;
  onEnvValChange: (val: string) => void;
  onEnvPathChange: (val: string) => void;
  onSaveUserEnv: (e: React.FormEvent) => void;
  onRemoveUserEnv: (key: string) => void;
  onAddUserPath: (dir: string) => void;
  onRemoveUserPath: (dir: string) => void;
  updateInfo: UpdateInfo | null;
  updateProgress: InstallProgress | null;
  downloadedInstallerPath: string | null;
  checkingUpdate: boolean;
  onCheckUpdate: () => void;
  onDownloadUpdate: () => void;
  onRevealPath: (path: string) => void;
  onOpenExternalUrl: (url: string) => void;
  backupJson: string;
  onBackupJsonChange: (val: string) => void;
  onExportBackup: () => void;
  onImportBackup: () => void;
  onCleanCache: () => void;
  isBusy: (key: string) => boolean;
}) {
  const t = MESSAGES[locale];
  const tw = t.workspace;
  const [subTab, setSubTab] = useState<SettingsSubTab>("modules");

  const tabs: { id: SettingsSubTab; label: string }[] = [
    { id: "general", label: tw.settingsTabGeneral },
    { id: "modules", label: tw.settingsTabModules },
    { id: "env", label: tw.settingsTabEnv },
    { id: "backup", label: tw.settingsTabBackup },
    { id: "about", label: tw.settingsTabAbout },
  ];

  return (
    <div className="space-y-5">
      {/* Calm elevated segmented tab bar */}
      <div className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-zinc-800/80 bg-zinc-950/70 p-0.5">
        {tabs.map((item) => (
          <button
            key={item.id}
            onClick={() => setSubTab(item.id)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-all ${
              subTab === item.id
                ? "bg-zinc-800 text-zinc-100 shadow-sm ring-1 ring-zinc-700/80"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div
        key={subTab}
        className={`oxenv-panel-enter ${subTab === "modules" ? "max-w-5xl" : "max-w-3xl"}`}
      >
      {subTab === "general" && (
        <div className="space-y-3.5">
          <section className="oxenv-card flex items-center justify-between gap-4 p-4">
            <div>
              <div className="text-[13px] font-semibold tracking-tight text-zinc-100">
                {t.settings.themeTitle}
              </div>
              <div className="mt-1 text-xs text-zinc-400/90">
                {t.settings.themeDesc}
              </div>
            </div>
            <div className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--ox-surface-border)] bg-zinc-950/70 p-0.5">
              {(
                [
                  { id: "light", label: t.settings.themeLight, icon: <Sun className="h-3 w-3" /> },
                  { id: "dark", label: t.settings.themeDark, icon: <Moon className="h-3 w-3" /> },
                  { id: "system", label: t.settings.themeSystem, icon: <Monitor className="h-3 w-3" /> },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSetThemeMode(item.id)}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-all ${
                    themeMode === item.id
                      ? "bg-orange-500/15 text-orange-300 ring-1 ring-orange-500/35"
                      : "text-zinc-400 hover:text-zinc-100"
                  }`}
                >
                  {item.icon}
                  {item.label}
                </button>
              ))}
            </div>
          </section>

          <section className="oxenv-card flex items-center justify-between gap-4 p-4">
            <div>
              <div className="text-[13px] font-semibold tracking-tight text-zinc-100">
                {t.settings.languageTitle}
              </div>
              <div className="mt-1 text-xs text-zinc-400/90">
                {t.settings.languageDesc}
              </div>
            </div>
            <div className="flex gap-2">
              {(["zh", "en"] as const).map((lang) => (
                <button
                  key={lang}
                  onClick={() => onSetLocale(lang)}
                  className={`h-8 rounded-md border px-3 text-xs font-medium transition-all ${
                    locale === lang
                      ? "border-orange-500/40 bg-orange-500/15 text-orange-300"
                      : "border-white/[0.08] bg-zinc-950/70 text-zinc-400 hover:text-zinc-100"
                  }`}
                >
                  {lang === "zh" ? "简体中文" : "English"}
                </button>
              ))}
            </div>
          </section>

          <section className="oxenv-card flex items-center justify-between gap-4 p-4">
            <div>
              <div className="text-[13px] font-semibold tracking-tight text-zinc-100">
                {t.settings.autostartTitle}
              </div>
              <div className="mt-1 text-xs text-zinc-400/90">
                {t.settings.autostartDesc}
              </div>
            </div>
            <Switch
              checked={autostartEnabled}
              disabled={isBusy("settings:autostart")}
              ariaLabel={t.settings.autostartTitle}
              onChange={() => onToggleAutostart(!autostartEnabled)}
            />
          </section>

          <section className="oxenv-card p-4">
            <div className="text-[13px] font-semibold tracking-tight text-zinc-100">
              {t.settings.dataDir}
            </div>
            <div className="mt-2 font-mono text-xs text-zinc-300">
              {settings?.oxenv_home ?? summary?.oxenv_home ?? "-"}
            </div>
          </section>

          <form onSubmit={onSaveManifestUrl} className="oxenv-card space-y-3 p-4">
            <div>
              <div className="text-[13px] font-semibold tracking-tight text-zinc-100">
                {t.settings.mirrorTitle}
              </div>
              <p className="mt-1 text-xs text-zinc-400/90">
                {t.settings.mirrorDesc}
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                value={manifestInput}
                onChange={(e) => onManifestInputChange(e.target.value)}
                placeholder={t.settings.mirrorPlaceholder}
                className="oxenv-input flex-1 font-mono"
              />
              <button
                type="submit"
                className="h-8 rounded-lg bg-orange-500 px-4 text-xs font-medium text-zinc-950 transition-colors hover:bg-orange-400"
              >
                {t.settings.save}
              </button>
            </div>
          </form>

          <section className="oxenv-card flex items-center justify-between gap-4 p-4">
            <div>
              <div className="text-[13px] font-semibold tracking-tight text-zinc-100">
                {t.settings.cacheTitle}
              </div>
              <div className="mt-1 text-xs text-zinc-400/90">
                {t.settings.cacheDesc}
              </div>
            </div>
            <button
              onClick={onCleanCache}
              className="h-8 rounded-md border border-white/[0.08] bg-zinc-800/90 px-3 text-xs font-medium text-zinc-100 transition-colors hover:bg-zinc-700"
            >
              {t.settings.cleanCache}
            </button>
          </section>
        </div>
      )}

      {subTab === "modules" && (
        <div className="space-y-6">
          <p className="text-xs text-zinc-400">{tw.modulesHint}</p>
          {CATEGORY_ORDER.map((cat) => {
            const items = services.filter((s) => s.category === cat);
            if (items.length === 0) return null;
            const allOn = items.every((s) => visibleModuleIds.has(s.id));
            return (
              <section key={cat} className="space-y-3">
                <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
                  <span className="text-xs font-semibold tracking-tight text-zinc-300">
                    {t.categories[cat]}
                  </span>
                  <Switch
                    checked={allOn}
                    ariaLabel={t.categories[cat]}
                    onChange={() => onToggleCategoryVisible(cat, !allOn)}
                  />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((svc) => {
                    const checked = visibleModuleIds.has(svc.id);
                    return (
                      <div
                        key={svc.id}
                        className="oxenv-card flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:border-white/[0.11]"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <ServiceIcon id={svc.id} size="sm" />
                          <div className="min-w-0">
                            <div className="truncate text-[13px] font-medium text-zinc-100">
                              {svc.name}
                            </div>
                            {svc.installed && (
                              <div className="text-[10px] text-emerald-400">
                                {t.status.installed}
                              </div>
                            )}
                          </div>
                        </div>
                        <Switch
                          checked={checked}
                          ariaLabel={svc.name}
                          onChange={() => onToggleModuleVisible(svc.id)}
                        />
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {subTab === "env" && (
        <section className="space-y-4 oxenv-card p-4">
          <div>
            <div className="text-sm font-medium">{t.settings.envTitle}</div>
            <p className="mt-1 text-xs text-zinc-500">{t.settings.envDesc}</p>
          </div>

          <label className="inline-flex items-center gap-2 rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-3 py-2 text-xs text-zinc-200">
            <input
              type="checkbox"
              checked={settings?.auto_write_env ?? true}
              onChange={(e) => onToggleAutoWriteEnv(e.target.checked)}
              className="accent-orange-500"
            />
            {t.settings.autoWriteLabel}
          </label>

          <form
            onSubmit={onSaveUserEnv}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <input
              value={envKeyInput}
              onChange={(e) => onEnvKeyChange(e.target.value)}
              placeholder={t.settings.envKeyPlaceholder}
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-orange-500/50 sm:w-56"
            />
            <input
              value={envValInput}
              onChange={(e) => onEnvValChange(e.target.value)}
              placeholder={t.settings.envValPlaceholder}
              className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-orange-500/50"
            />
            <button
              type="submit"
              className="rounded-lg bg-orange-500 px-4 py-2 text-xs font-medium text-zinc-950 hover:bg-orange-400"
            >
              {t.settings.envSave}
            </button>
          </form>

          {Object.keys(userEnv?.vars ?? {}).length === 0 ? (
            <div className="text-xs text-zinc-500">
              {t.settings.envEmptyVars}
            </div>
          ) : (
            <div className="divide-y divide-[var(--ox-divider)] rounded-lg border border-zinc-800/80 bg-zinc-950/60">
              {Object.entries(userEnv?.vars ?? {}).map(([k, v]) => (
                <div
                  key={k}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1 truncate font-mono">
                    <span className="text-orange-300">{k}</span>
                    <span className="text-zinc-500"> = </span>
                    <span className="text-zinc-200">{v}</span>
                  </div>
                  <button
                    onClick={() => onRemoveUserEnv(k)}
                    className="shrink-0 rounded border border-zinc-800 px-2 py-0.5 text-[11px] text-zinc-400 hover:border-red-500/40 hover:text-red-300"
                  >
                    {t.settings.removeBtn}
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-col gap-2 border-t border-zinc-800/60 pt-3 sm:flex-row">
            <input
              value={envPathInput}
              onChange={(e) => onEnvPathChange(e.target.value)}
              placeholder={t.settings.envPathPlaceholder}
              className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-orange-500/50"
            />
            <button
              type="button"
              onClick={() => onAddUserPath(envPathInput)}
              className="rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
            >
              {t.settings.envAddPath}
            </button>
          </div>

          {(userEnv?.managed_paths ?? []).length > 0 && (
            <div className="divide-y divide-[var(--ox-divider)] rounded-lg border border-zinc-800/80 bg-zinc-950/60">
              {(userEnv?.managed_paths ?? []).map((dir) => (
                <div
                  key={dir}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                >
                  <span className="truncate font-mono text-zinc-300">{dir}</span>
                  <button
                    onClick={() => onRemoveUserPath(dir)}
                    className="shrink-0 rounded border border-zinc-800 px-2 py-0.5 text-[11px] text-zinc-400 hover:border-red-500/40 hover:text-red-300"
                  >
                    {t.settings.removeBtn}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {subTab === "backup" && (
        <section className="space-y-3 oxenv-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-medium">{t.settings.backupTitle}</div>
              <div className="mt-1 text-xs text-zinc-500">
                {t.settings.backupDesc}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={onExportBackup}
                disabled={isBusy("settings:export")}
                className="rounded-md border border-[var(--ox-input-border)] bg-[var(--ox-surface)] px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-[var(--ox-hover)] disabled:opacity-60"
              >
                {t.settings.exportBtn}
              </button>
              <button
                onClick={onImportBackup}
                disabled={!backupJson.trim() || isBusy("settings:import")}
                className="rounded-md bg-orange-500 px-3 py-1.5 text-xs font-medium text-zinc-950 hover:bg-orange-400 disabled:opacity-40"
              >
                {t.settings.importBtn}
              </button>
            </div>
          </div>
          <textarea
            value={backupJson}
            onChange={(e) => onBackupJsonChange(e.target.value)}
            rows={8}
            placeholder={t.settings.backupPlaceholder}
            className="oxenv-scroll w-full rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-[11px] text-zinc-200 outline-none focus:border-orange-500/50"
          />
        </section>
      )}

      {subTab === "about" && (() => {
        const dlBusy = isBusy("settings:update-download");
        const pct =
          updateProgress &&
          updateProgress.total_bytes &&
          updateProgress.total_bytes > 0
            ? Math.min(
                100,
                Math.round(
                  (updateProgress.downloaded_bytes /
                    updateProgress.total_bytes) *
                    100
                )
              )
            : null;
        const fmtMb = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
        return (
          <div className="space-y-4">
          <section className="oxenv-card space-y-4 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/oxenv-logo.svg"
                  alt="OxEnv"
                  className="h-9 w-9 shrink-0"
                />
                <div>
                  <div className="flex items-center gap-2 text-sm font-medium text-zinc-100">
                    <span>{t.settings.updateTitle}</span>
                    <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                      v{appVersion}
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-zinc-500">
                    {updateInfo
                      ? !updateInfo.has_published_release
                        ? t.settings.updateNoRelease(updateInfo.current_version)
                        : updateInfo.update_available
                          ? t.settings.updateAvailable(
                              updateInfo.latest_version ?? ""
                            )
                          : t.settings.updateUpToDate(
                              updateInfo.current_version
                            )
                      : t.settings.updateCurrent(appVersion)}
                    {updateInfo?.published_at &&
                      ` · ${updateInfo.published_at}`}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {updateInfo?.update_available && updateInfo.download_asset && (
                  <button
                    onClick={onDownloadUpdate}
                    disabled={dlBusy}
                    className="inline-flex items-center gap-1.5 rounded-md bg-orange-500 px-3 py-1.5 text-xs font-medium text-zinc-950 hover:bg-orange-400 disabled:cursor-wait disabled:opacity-60"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {dlBusy
                      ? updateProgress?.phase === "verifying"
                        ? t.settings.verifyingUpdate
                        : t.settings.downloadingUpdate
                      : t.settings.downloadInstallBtn}
                    {!dlBusy &&
                      updateInfo.download_asset.size_bytes != null && (
                        <span className="font-mono text-[10px] opacity-80">
                          ({fmtMb(updateInfo.download_asset.size_bytes)})
                        </span>
                      )}
                  </button>
                )}
                {updateInfo?.update_available && (
                  <button
                    onClick={() => onOpenExternalUrl(updateInfo.release_url)}
                    className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium ${
                      updateInfo.download_asset
                        ? "border border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700"
                        : "bg-orange-500 text-zinc-950 hover:bg-orange-400"
                    }`}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    {t.settings.openReleaseBtn}
                  </button>
                )}
                <button
                  onClick={onCheckUpdate}
                  disabled={checkingUpdate || dlBusy}
                  className="rounded-md border border-[var(--ox-input-border)] bg-[var(--ox-surface)] px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-[var(--ox-hover)] disabled:opacity-50"
                >
                  {checkingUpdate
                    ? t.settings.checkingUpdate
                    : t.settings.checkUpdateBtn}
                </button>
              </div>
            </div>

            {updateProgress && (
              <div className="space-y-1.5 rounded-lg border border-orange-500/20 bg-zinc-950/70 p-3">
                <div className="flex items-center justify-between text-[11px] text-zinc-300">
                  <span className="truncate font-mono">
                    {updateProgress.version}
                  </span>
                  <span className="shrink-0 font-mono text-orange-300">
                    {updateProgress.phase === "verifying"
                      ? t.settings.verifyingUpdate
                      : pct != null
                        ? `${pct}% (${fmtMb(updateProgress.downloaded_bytes)} / ${fmtMb(updateProgress.total_bytes ?? 0)})`
                        : fmtMb(updateProgress.downloaded_bytes)}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full rounded-full bg-orange-500 transition-all duration-150"
                    style={{
                      width:
                        updateProgress.phase === "verifying"
                          ? "100%"
                          : `${pct ?? 15}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {downloadedInstallerPath && !updateProgress && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/5 px-3 py-2 text-xs text-emerald-200">
                <span className="truncate font-mono text-[11px]">
                  {downloadedInstallerPath}
                </span>
                <button
                  type="button"
                  onClick={() => onRevealPath(downloadedInstallerPath)}
                  className="inline-flex shrink-0 items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/20"
                >
                  <FolderOpen className="h-3 w-3" />
                  {t.settings.openInstallerFolder}
                </button>
              </div>
            )}

            {updateInfo?.notes && (
              <div className="space-y-1.5 border-t border-white/[0.06] pt-3">
                <div className="text-[11px] font-medium text-zinc-400">
                  {t.settings.releaseNotesLabel}
                </div>
                <pre className="oxenv-scroll max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg border border-white/[0.06] bg-zinc-950/70 p-3 font-sans text-xs leading-relaxed text-zinc-300">
                  {updateInfo.notes}
                </pre>
              </div>
            )}
          </section>

          <section className="oxenv-card space-y-4 p-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <img
                  src="/oxenv-logo.svg"
                  alt="OxEnv"
                  className="h-12 w-12 shrink-0 drop-shadow-[0_6px_14px_rgba(249,115,22,0.28)]"
                />
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-base font-semibold tracking-tight text-zinc-100">
                      OxEnv
                    </span>
                    <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                      v{appVersion}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-400">
                    {t.settings.aboutTagline}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 border-t border-white/[0.06] pt-3.5 sm:grid-cols-2">
              <div>
                <div className="text-[11px] text-zinc-500">
                  {t.settings.aboutPlatform}
                </div>
                <div className="mt-0.5 text-xs font-medium text-zinc-200">
                  {summary
                    ? `${summary.os} · ${summary.arch} · ${summary.cpu_count} CPUs`
                    : "-"}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-500">
                  {t.settings.aboutLicense}
                </div>
                <div className="mt-0.5 text-xs font-medium text-zinc-200">
                  MIT OR Apache-2.0
                </div>
              </div>
              <div className="sm:col-span-2">
                <div className="text-[11px] text-zinc-500">
                  {t.settings.aboutHome}
                </div>
                <div className="mt-0.5 truncate font-mono text-[11px] text-zinc-300">
                  {settings?.oxenv_home ?? summary?.oxenv_home ?? "-"}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3.5">
              {[
                {
                  label: t.settings.aboutRepo,
                  url: "https://github.com/radiumCN/oxenv",
                },
                {
                  label: t.settings.aboutReleases,
                  url: "https://github.com/radiumCN/oxenv/releases",
                },
                {
                  label: t.settings.aboutIssues,
                  url: "https://github.com/radiumCN/oxenv/issues",
                },
              ].map((link) => (
                <button
                  key={link.url}
                  type="button"
                  onClick={() => onOpenExternalUrl(link.url)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/[0.08] bg-zinc-950/60 px-3 text-xs font-medium text-zinc-300 transition-colors hover:border-white/[0.14] hover:text-zinc-100"
                >
                  <ExternalLink className="h-3 w-3 text-zinc-400" />
                  {link.label}
                </button>
              ))}
            </div>
          </section>
          </div>
        );
      })()}
      </div>
    </div>
  );
}
