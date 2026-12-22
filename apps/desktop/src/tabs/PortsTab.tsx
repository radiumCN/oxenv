import { OriginBadge } from "../components/Badges";
import { ServiceIcon } from "../components/ServiceIcon";
import { MESSAGES, type Locale } from "../i18n";
import type { PortStatus } from "../types";

export function PortsTab({
  locale,
  ports,
  portQuery,
  confirmKillPid,
  isBusy,
  onPortQueryChange,
  onConfirmKillPid,
  onKillPortPid,
}: {
  locale: Locale;
  ports: PortStatus[];
  portQuery: string;
  confirmKillPid: number | null;
  isBusy: (key: string) => boolean;
  onPortQueryChange: (val: string) => void;
  onConfirmKillPid: (pid: number | null) => void;
  onKillPortPid: (pid: number) => void;
}) {
  const t = MESSAGES[locale];
  const filtered = ports.filter((p) => {
    const q = portQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      String(p.port).includes(q) ||
      (p.service_name ?? "").toLowerCase().includes(q) ||
      (p.process_name ?? "").toLowerCase().includes(q) ||
      String(p.pid ?? "").includes(q)
    );
  });

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <input
          value={portQuery}
          onChange={(e) => onPortQueryChange(e.target.value)}
          placeholder={t.ports.searchPlaceholder}
          className="w-full max-w-sm rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-1.5 text-xs text-zinc-100 outline-none focus:border-orange-500/50"
        />
      </div>
      <div className="overflow-hidden rounded-xl border border-zinc-800/80 bg-zinc-900/40">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-zinc-800/80 text-zinc-400">
            <tr>
              <th className="px-4 py-3 font-medium">{t.ports.colPort}</th>
              <th className="px-4 py-3 font-medium">{t.ports.colService}</th>
              <th className="px-4 py-3 font-medium">{t.ports.colOrigin}</th>
              <th className="px-4 py-3 font-medium">{t.ports.colPidProcess}</th>
              <th className="px-4 py-3 font-medium">{t.ports.colState}</th>
              <th className="px-4 py-3 text-right font-medium">
                {t.ports.colAction}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60">
            {filtered.map((p) => (
              <tr key={p.port}>
                <td className="px-4 py-3 font-mono text-zinc-200">{p.port}</td>
                <td className="px-4 py-3 text-zinc-300">
                  <div className="flex items-center gap-2">
                    {p.service_id && (
                      <ServiceIcon id={p.service_id} size="xs" />
                    )}
                    <span>{p.service_name ?? "-"}</span>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <OriginBadge origin={p.origin} locale={locale} />
                </td>
                <td className="px-4 py-3 font-mono text-zinc-400">
                  {p.pid
                    ? `${p.pid}${p.process_name ? ` (${p.process_name})` : ""}`
                    : "-"}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={
                      p.listening ? "text-emerald-400" : "text-zinc-500"
                    }
                  >
                    {p.listening ? t.ports.listening : t.ports.free}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  {p.pid ? (
                    confirmKillPid === p.pid ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => onKillPortPid(p.pid!)}
                          disabled={isBusy(`port:kill:${p.pid}`)}
                          className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-60"
                        >
                          {t.ports.confirmKill}
                        </button>
                        <button
                          onClick={() => onConfirmKillPid(null)}
                          className="rounded-md border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
                        >
                          {t.ports.cancel}
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => onConfirmKillPid(p.pid!)}
                        className="rounded-md border border-zinc-800 px-2.5 py-1 text-xs text-zinc-400 hover:border-red-500/40 hover:text-red-300"
                      >
                        {t.ports.killBtn}
                      </button>
                    )
                  ) : (
                    <span className="text-zinc-600">-</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
