import { Copy, ExternalLink, ShieldCheck } from "lucide-react";
import { Select } from "../components/Select";
import { ServiceIcon } from "../components/ServiceIcon";
import { MESSAGES, type Locale } from "../i18n";
import type { ProxyEngine, ProxySyncResult, SiteRecord } from "../types";

export function SitesTab({
  locale,
  sites,
  mkcertInstalled,
  siteDomain,
  siteUpstream,
  siteEngine,
  siteTls,
  syncResult,
  proxyPreviewTab,
  hostsPreview,
  isBusy,
  onSiteDomainChange,
  onSiteUpstreamChange,
  onSiteEngineChange,
  onSiteTlsChange,
  onProxyPreviewTabChange,
  onAddSite,
  onTrustCa,
  onInstallMkcertAndTrust,
  onWriteHosts,
  onSyncProxy,
  onOpenExternalUrl,
  onIssueCert,
  onToggleSite,
  onRemoveSite,
  onCopyText,
}: {
  locale: Locale;
  sites: SiteRecord[];
  mkcertInstalled: boolean;
  siteDomain: string;
  siteUpstream: string;
  siteEngine: ProxyEngine;
  siteTls: boolean;
  syncResult: ProxySyncResult | null;
  proxyPreviewTab: "caddy" | "nginx";
  hostsPreview: string;
  isBusy: (key: string) => boolean;
  onSiteDomainChange: (val: string) => void;
  onSiteUpstreamChange: (val: string) => void;
  onSiteEngineChange: (val: ProxyEngine) => void;
  onSiteTlsChange: (val: boolean) => void;
  onProxyPreviewTabChange: (tab: "caddy" | "nginx") => void;
  onAddSite: (e: React.FormEvent) => void;
  onTrustCa: () => void;
  onInstallMkcertAndTrust: () => void;
  onWriteHosts: () => void;
  onSyncProxy: () => void;
  onOpenExternalUrl: (url: string) => void;
  onIssueCert: (site: SiteRecord) => void;
  onToggleSite: (site: SiteRecord) => void;
  onRemoveSite: (site: SiteRecord) => void;
  onCopyText: (text: string) => void;
}) {
  const t = MESSAGES[locale];
  return (
    <div className="space-y-6">
      <form
        onSubmit={onAddSite}
        className="flex flex-col gap-3 rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4 sm:flex-row sm:items-center"
      >
        <input
          value={siteDomain}
          onChange={(e) => onSiteDomainChange(e.target.value)}
          placeholder={t.sites.domainPlaceholder}
          className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 outline-none focus:border-orange-500/50"
        />
        <input
          value={siteUpstream}
          onChange={(e) => onSiteUpstreamChange(e.target.value)}
          placeholder={t.sites.upstreamPlaceholder}
          className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-orange-500/50"
        />
        <Select<ProxyEngine>
          value={siteEngine}
          onChange={onSiteEngineChange}
          className="min-w-[120px]"
          options={[
            {
              value: "caddy",
              label: "Caddy",
              icon: <ServiceIcon id="caddy" size="xs" />,
            },
            {
              value: "nginx",
              label: "Nginx",
              icon: <ServiceIcon id="nginx" size="xs" />,
            },
          ]}
        />
        <label className="inline-flex items-center gap-1.5 text-xs text-zinc-300">
          <input
            type="checkbox"
            checked={siteTls}
            onChange={(e) => onSiteTlsChange(e.target.checked)}
            className="accent-orange-500"
          />
          {t.sites.tlsLabel}
        </label>
        <button
          type="submit"
          className="rounded-lg bg-orange-500 px-4 py-2 text-xs font-medium text-zinc-950 hover:bg-orange-400"
        >
          {t.sites.addSite}
        </button>
      </form>

      <section className="overflow-hidden rounded-xl border border-zinc-800/80 bg-zinc-900/40">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 px-4 py-3">
          <span className="text-sm font-medium">{t.sites.localSites}</span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={onTrustCa}
              disabled={isBusy("sites:trust-ca")}
              className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1 text-xs font-medium text-zinc-100 hover:bg-zinc-700 disabled:cursor-wait disabled:opacity-60"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              {t.sites.trustCa}
            </button>
            <button
              onClick={onWriteHosts}
              disabled={isBusy("sites:write-hosts")}
              className="rounded-md border border-orange-500/40 bg-orange-500/15 px-3 py-1 text-xs font-medium text-orange-300 hover:bg-orange-500/25 disabled:cursor-wait disabled:opacity-60"
            >
              {t.sites.writeHosts}
            </button>
            <button
              onClick={onSyncProxy}
              disabled={isBusy("sites:sync")}
              className="rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1 text-xs font-medium text-zinc-100 hover:bg-zinc-700 disabled:cursor-wait disabled:opacity-60"
            >
              {t.sites.syncAndPreview}
            </button>
          </div>
        </div>
        {!mkcertInstalled && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/20 bg-amber-500/5 px-4 py-2.5 text-xs">
            <span className="text-amber-200/90">{t.sites.mkcertMissing}</span>
            <button
              onClick={onInstallMkcertAndTrust}
              disabled={isBusy("sites:install-mkcert")}
              className="rounded-md bg-orange-500 px-3 py-1 text-xs font-medium text-zinc-950 hover:bg-orange-400 disabled:cursor-wait disabled:opacity-60"
            >
              {isBusy("sites:install-mkcert")
                ? t.sites.installingMkcert
                : t.sites.installMkcertAndTrust}
            </button>
          </div>
        )}
        {sites.length === 0 ? (
          <div className="p-6 text-center text-xs text-zinc-500">
            {t.sites.emptySites}
          </div>
        ) : (
          <div className="divide-y divide-zinc-800/60">
            {sites.map((site) => (
              <div
                key={site.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-medium text-zinc-100">
                      {site.tls ? "https://" : "http://"}
                      {site.domain}
                    </span>
                    <span className="rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 text-[10px] uppercase text-zinc-300">
                      {site.engine}
                    </span>
                    {site.cert_path && (
                      <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-300">
                        <ShieldCheck className="h-3 w-3" /> mkcert
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-xs text-zinc-500">
                    -&gt; {site.upstream}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() =>
                      onOpenExternalUrl(
                        `${site.tls ? "https" : "http"}://${site.domain}`
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700"
                  >
                    <ExternalLink className="h-3 w-3" />
                    {t.sites.openSite}
                  </button>
                  <button
                    onClick={() => onIssueCert(site)}
                    disabled={isBusy(`site:${site.id}:cert`)}
                    className="rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700 disabled:cursor-wait disabled:opacity-60"
                  >
                    {t.sites.issueCert}
                  </button>
                  <button
                    onClick={() => onToggleSite(site)}
                    className="rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700"
                  >
                    {site.enabled ? t.sites.disable : t.sites.enable}
                  </button>
                  <button
                    onClick={() => onRemoveSite(site)}
                    className="rounded-md border border-zinc-800 px-2.5 py-1 text-xs text-zinc-400 hover:border-red-500/40 hover:text-red-300"
                  >
                    {t.sites.remove}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {syncResult && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-zinc-800/80 bg-zinc-950 p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => onProxyPreviewTabChange("caddy")}
                  className={`rounded border px-2 py-0.5 text-[11px] font-medium ${
                    proxyPreviewTab === "caddy"
                      ? "border-orange-500/40 bg-orange-500/15 text-orange-300"
                      : "border-zinc-800 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {t.sites.caddyfileTitle(syncResult.caddy_site_count)}
                </button>
                <button
                  onClick={() => onProxyPreviewTabChange("nginx")}
                  className={`rounded border px-2 py-0.5 text-[11px] font-medium ${
                    proxyPreviewTab === "nginx"
                      ? "border-orange-500/40 bg-orange-500/15 text-orange-300"
                      : "border-zinc-800 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {t.sites.nginxTitle(syncResult.nginx_site_count)}
                </button>
              </div>
              <button
                onClick={() =>
                  onCopyText(
                    proxyPreviewTab === "caddy"
                      ? syncResult.caddyfile_preview
                      : syncResult.nginx_preview
                  )
                }
                className="inline-flex items-center gap-1 rounded border border-zinc-800 px-2 py-0.5 text-[11px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
              >
                <Copy className="h-3 w-3" />
                {t.sites.copyConfig}
              </button>
            </div>
            <pre className="oxenv-scroll max-h-64 overflow-auto font-mono text-[11px] text-zinc-400">
              {proxyPreviewTab === "caddy"
                ? syncResult.caddyfile_preview
                : syncResult.nginx_preview}
            </pre>
          </div>
          <div className="rounded-xl border border-zinc-800/80 bg-zinc-950 p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-zinc-300">
                {t.sites.hostsPreviewTitle}
              </span>
              <button
                onClick={() => onCopyText(hostsPreview)}
                className="inline-flex items-center gap-1 rounded border border-zinc-800 px-2 py-0.5 text-[11px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
              >
                <Copy className="h-3 w-3" />
                {t.sites.copyConfig}
              </button>
            </div>
            <pre className="oxenv-scroll max-h-64 overflow-auto font-mono text-[11px] text-zinc-400">
              {hostsPreview}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
