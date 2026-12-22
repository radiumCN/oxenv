import { ExternalLink } from "lucide-react";
import { MESSAGES, type Locale } from "../i18n";
import type {
  HostSummary,
  OxEnvSettings,
  UpdateInfo,
  UserEnvSnapshot,
} from "../types";

export function SettingsTab({
  locale,
  onSetLocale,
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
  checkingUpdate,
  onCheckUpdate,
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
  checkingUpdate: boolean;
  onCheckUpdate: () => void;
  onOpenExternalUrl: (url: string) => void;
  backupJson: string;
  onBackupJsonChange: (val: string) => void;
  onExportBackup: () => void;
  onImportBackup: () => void;
  onCleanCache: () => void;
  isBusy: (key: string) => boolean;
}) {
  const t = MESSAGES[locale];
  return (
    <div className="space-y-6">
      <section className="flex items-center justify-between rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4">
        <div>
          <div className="text-sm font-medium">{t.settings.languageTitle}</div>
          <div className="mt-1 text-xs text-zinc-500">
            {t.settings.languageDesc}
          </div>
        </div>
        <div className="flex gap-2">
          {(["zh", "en"] as const).map((lang) => (
            <button
              key={lang}
              onClick={() => onSetLocale(lang)}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                locale === lang
                  ? "border-orange-500/40 bg-orange-500/15 text-orange-300"
                  : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {lang === "zh" ? "简体中文" : "English"}
            </button>
          ))}
        </div>
      </section>

      <section className="flex items-center justify-between gap-4 rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4">
        <div>
          <div className="text-sm font-medium">{t.settings.autostartTitle}</div>
          <div className="mt-1 text-xs text-zinc-500">
            {t.settings.autostartDesc}
          </div>
        </div>
        <label className="inline-flex shrink-0 cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={autostartEnabled}
            disabled={isBusy("settings:autostart")}
            onChange={(e) => onToggleAutostart(e.target.checked)}
            className="h-4 w-4 accent-orange-500"
          />
        </label>
      </section>

      <section className="rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4">
        <div className="text-sm font-medium">{t.settings.dataDir}</div>
        <div className="mt-2 font-mono text-xs text-zinc-400">
          {settings?.oxenv_home ?? summary?.oxenv_home ?? "-"}
        </div>
      </section>

      <form
        onSubmit={onSaveManifestUrl}
        className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4"
      >
        <div className="text-sm font-medium">{t.settings.mirrorTitle}</div>
        <p className="text-xs text-zinc-500">{t.settings.mirrorDesc}</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            value={manifestInput}
            onChange={(e) => onManifestInputChange(e.target.value)}
            placeholder={t.settings.mirrorPlaceholder}
            className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-orange-500/50"
          />
          <button
            type="submit"
            className="rounded-lg bg-orange-500 px-4 py-2 text-xs font-medium text-zinc-950 hover:bg-orange-400"
          >
            {t.settings.save}
          </button>
        </div>
      </form>

      <section className="space-y-4 rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4">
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
          <div className="text-xs text-zinc-500">{t.settings.envEmptyVars}</div>
        ) : (
          <div className="divide-y divide-zinc-800/60 rounded-lg border border-zinc-800/80 bg-zinc-950/60">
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
          <div className="divide-y divide-zinc-800/60 rounded-lg border border-zinc-800/80 bg-zinc-950/60">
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

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4">
        <div>
          <div className="text-sm font-medium">{t.settings.updateTitle}</div>
          <div className="mt-1 text-xs text-zinc-500">
            {updateInfo
              ? !updateInfo.has_published_release
                ? t.settings.updateNoRelease(updateInfo.current_version)
                : updateInfo.update_available
                  ? t.settings.updateAvailable(updateInfo.latest_version ?? "")
                  : t.settings.updateUpToDate(updateInfo.current_version)
              : t.settings.updateCurrent(appVersion)}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {updateInfo?.update_available && (
            <button
              onClick={() => onOpenExternalUrl(updateInfo.release_url)}
              className="inline-flex items-center gap-1 rounded-md bg-orange-500 px-3 py-1.5 text-xs font-medium text-zinc-950 hover:bg-orange-400"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {t.settings.openReleaseBtn}
            </button>
          )}
          <button
            onClick={onCheckUpdate}
            disabled={checkingUpdate}
            className="rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700 disabled:opacity-50"
          >
            {checkingUpdate
              ? t.settings.checkingUpdate
              : t.settings.checkUpdateBtn}
          </button>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4">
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
              className="rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700 disabled:opacity-60"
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
          rows={5}
          placeholder={t.settings.backupPlaceholder}
          className="oxenv-scroll w-full rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-[11px] text-zinc-200 outline-none focus:border-orange-500/50"
        />
      </section>

      <section className="flex items-center justify-between rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4">
        <div>
          <div className="text-sm font-medium">{t.settings.cacheTitle}</div>
          <div className="mt-1 text-xs text-zinc-500">
            {t.settings.cacheDesc}
          </div>
        </div>
        <button
          onClick={onCleanCache}
          className="rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
        >
          {t.settings.cleanCache}
        </button>
      </section>
    </div>
  );
}
