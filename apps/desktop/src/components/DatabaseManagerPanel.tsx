import { useState } from "react";
import {
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { api } from "../lib/api";
import type { DatabaseEntry, QueryResult, SqlConnection } from "../types";
import type { Locale } from "../i18n";

export function DatabaseManagerPanel({
  serviceId,
  defaultPort,
  locale,
  onNotice,
  onError,
}: {
  serviceId: "mysql" | "mariadb" | "postgres";
  defaultPort: number;
  locale: Locale;
  onNotice: (msg: string | null) => void;
  onError: (msg: string | null) => void;
}) {
  const isPg = serviceId === "postgres";
  const defaultUser = isPg ? "postgres" : "root";
  const storageKey = `oxenv.db_conn.${serviceId}`;

  const [host, setHost] = useState<string>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
      return saved.host || "127.0.0.1";
    } catch {
      return "127.0.0.1";
    }
  });
  const [port, setPort] = useState<string>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
      return String(saved.port || defaultPort);
    } catch {
      return String(defaultPort);
    }
  });
  const [user, setUser] = useState<string>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
      return saved.user || defaultUser;
    } catch {
      return defaultUser;
    }
  });
  const [password, setPassword] = useState<string>("");
  const [showPw, setShowPw] = useState<boolean>(false);

  const [initUser, setInitUser] = useState<string>(defaultUser);
  const [initPw, setInitPw] = useState<string>("");
  const [initializing, setInitializing] = useState<boolean>(false);

  const [databases, setDatabases] = useState<DatabaseEntry[]>([]);
  const [connected, setConnected] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [newDbName, setNewDbName] = useState<string>("");
  const [confirmDrop, setConfirmDrop] = useState<string | null>(null);
  const [selectedDb, setSelectedDb] = useState<string>(
    isPg ? "postgres" : "information_schema"
  );
  const [sql, setSql] = useState<string>(
    isPg
      ? "SELECT tablename FROM pg_tables WHERE schemaname = 'public';"
      : "SHOW TABLES;"
  );
  const [queryResult, setQueryResult] = useState<QueryResult | null>(null);
  const [runningSql, setRunningSql] = useState<boolean>(false);
  const [newPassInput, setNewPassInput] = useState<string>("");

  const zh = locale === "zh";

  const makeConn = (): SqlConnection => {
    const parsedPort = Number(port) || defaultPort;
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({ host: host.trim(), port: parsedPort, user: user.trim() })
      );
    } catch {
      // ignore storage errors
    }
    return {
      host: host.trim() || "127.0.0.1",
      port: parsedPort,
      user: user.trim() || defaultUser,
      password,
    };
  };

  const handleInit = async () => {
    setInitializing(true);
    onError(null);
    onNotice(null);
    try {
      const dir = isPg
        ? await api.initPostgresDb(initUser.trim() || "postgres", initPw)
        : await api.initMysqlDb(serviceId, initPw);
      setUser(isPg ? initUser.trim() || "postgres" : "root");
      setPassword(initPw);
      onNotice(
        zh
          ? `实例初始化成功（${dir}），已设置账号密码。启动服务后即可连接管理。`
          : `Initialized data directory (${dir}) with credentials. Start the service to connect.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setInitializing(false);
    }
  };

  const handleConnect = async () => {
    setLoading(true);
    onError(null);
    try {
      const list = await api.dbListDatabases(serviceId, makeConn());
      setDatabases(list);
      setConnected(true);
      if (list.length > 0 && !list.some((d) => d.name === selectedDb)) {
        const firstUser = list.find((d) => !d.is_system) ?? list[0];
        setSelectedDb(firstUser.name);
      }
    } catch (err) {
      setConnected(false);
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleCreateDb = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newDbName.trim();
    if (!name) return;
    onError(null);
    onNotice(null);
    try {
      await api.dbCreateDatabase(serviceId, makeConn(), name);
      setNewDbName("");
      onNotice(zh ? `已创建数据库：${name}` : `Created database: ${name}`);
      await handleConnect();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDropDb = async (name: string) => {
    onError(null);
    onNotice(null);
    try {
      await api.dbDropDatabase(serviceId, makeConn(), name);
      setConfirmDrop(null);
      onNotice(zh ? `已删除数据库：${name}` : `Dropped database: ${name}`);
      await handleConnect();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRunSql = async () => {
    if (!sql.trim()) return;
    setRunningSql(true);
    onError(null);
    try {
      const res = await api.dbQuery(serviceId, makeConn(), selectedDb, sql);
      setQueryResult(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setRunningSql(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPassInput) return;
    onError(null);
    onNotice(null);
    try {
      await api.dbChangePassword(
        serviceId,
        makeConn(),
        user.trim() || defaultUser,
        newPassInput
      );
      setPassword(newPassInput);
      setNewPassInput("");
      onNotice(
        zh ? `已更新账号 ${user || defaultUser} 的密码。` : `Updated password for ${user || defaultUser}.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="max-w-5xl space-y-4">
      {/* Initialize Cluster & Credentials */}
      <section className="oxenv-card space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-zinc-100">
            <KeyRound className="h-3.5 w-3.5 text-zinc-400" />
            {zh ? "初始化实例与管理员账号" : "Initialize Cluster & Credentials"}
          </div>
          <span className="text-[11px] text-zinc-500">
            {zh
              ? "仅对 OxEnv 托管实例生效（密码不写入命令参数）"
              : "For OxEnv-managed instances (password never exposed in argv)"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={isPg ? initUser : "root"}
            disabled={!isPg}
            onChange={(e) => setInitUser(e.target.value)}
            placeholder={defaultUser}
            className="oxenv-input w-36 font-mono disabled:opacity-60"
          />
          <input
            type={showPw ? "text" : "password"}
            value={initPw}
            onChange={(e) => setInitPw(e.target.value)}
            placeholder={
              zh ? "设置初始密码（留空则无密码）" : "Initial password (optional)"
            }
            className="oxenv-input min-w-[200px] flex-1 font-mono"
          />
          <button
            type="button"
            onClick={() => void handleInit()}
            disabled={initializing}
            className="oxenv-btn-quiet"
          >
            {initializing
              ? zh
                ? "初始化中..."
                : "Initializing..."
              : zh
                ? "初始化并设置密码"
                : "Init & Set Password"}
          </button>
        </div>
      </section>

      {/* Connection Bar */}
      <section className="oxenv-card space-y-3 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-zinc-100">
            <Database className="h-3.5 w-3.5 text-zinc-400" />
            {zh ? "连接数据库" : "Connect to Server"}
          </div>
          {connected && (
            <span className="oxenv-badge-running inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--ox-running)]" />
              {zh ? `${databases.length} 个数据库` : `${databases.length} databases`}
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
          <input
            value={host}
            onChange={(e) => setHost(e.target.value)}
            placeholder="127.0.0.1"
            className="oxenv-input font-mono sm:col-span-3"
          />
          <input
            value={port}
            onChange={(e) => setPort(e.target.value)}
            placeholder={String(defaultPort)}
            className="oxenv-input font-mono sm:col-span-2"
          />
          <input
            value={user}
            onChange={(e) => setUser(e.target.value)}
            placeholder={defaultUser}
            className="oxenv-input font-mono sm:col-span-2"
          />
          <div className="relative sm:col-span-3">
            <input
              type={showPw ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={zh ? "密码" : "Password"}
              className="oxenv-input w-full pr-8 font-mono"
            />
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200"
              aria-label="Toggle password"
            >
              {showPw ? (
                <EyeOff className="h-3.5 w-3.5" />
              ) : (
                <Eye className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
          <button
            type="button"
            onClick={() => void handleConnect()}
            disabled={loading}
            className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-orange-500 px-3 text-xs font-medium text-zinc-950 transition-colors disabled:opacity-50 sm:col-span-2"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
            {connected ? (zh ? "刷新" : "Refresh") : zh ? "连接" : "Connect"}
          </button>
        </div>
      </section>

      {connected && (
        <>
          {/* Databases List */}
          <section className="oxenv-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ox-divider)] px-4 py-3">
              <span className="text-[13px] font-semibold text-zinc-100">
                {zh ? "数据库列表" : "Databases"}
              </span>
              <form
                onSubmit={(e) => void handleCreateDb(e)}
                className="flex items-center gap-2"
              >
                <input
                  value={newDbName}
                  onChange={(e) => setNewDbName(e.target.value)}
                  placeholder={zh ? "新数据库名..." : "New database..."}
                  className="oxenv-input h-7 w-44 font-mono"
                />
                <button
                  type="submit"
                  className="oxenv-btn-quiet gap-1"
                >
                  <Plus className="h-3 w-3" />
                  {zh ? "新建" : "Create"}
                </button>
              </form>
            </div>

            <div className="oxenv-scroll max-h-64 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <tbody className="divide-y divide-[var(--ox-divider)]">
                  {databases.map((db) => (
                    <tr
                      key={db.name}
                      className={`transition-colors hover:bg-[var(--ox-hover)] ${
                        selectedDb === db.name ? "bg-[var(--ox-hover)]" : ""
                      }`}
                    >
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          onClick={() => setSelectedDb(db.name)}
                          className="flex cursor-pointer items-center gap-2 font-mono font-medium text-zinc-100"
                        >
                          <span>{db.name}</span>
                          {db.is_system && (
                            <span className="rounded border border-[var(--ox-surface-border)] px-1.5 py-0.5 font-sans text-[10px] text-zinc-500">
                              {zh ? "系统" : "system"}
                            </span>
                          )}
                        </button>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-zinc-500">
                        {db.size ?? "-"}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {!db.is_system &&
                          (confirmDrop === db.name ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleDropDb(db.name)}
                                className="h-6 rounded bg-red-600 px-2 text-[11px] font-medium text-white hover:bg-red-500"
                              >
                                {zh ? "确认删除" : "Confirm"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDrop(null)}
                                className="h-6 rounded border border-[var(--ox-input-border)] px-2 text-[11px] text-zinc-400"
                              >
                                {zh ? "取消" : "Cancel"}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDrop(db.name)}
                              className="inline-flex h-6 items-center gap-1 rounded border border-transparent px-2 text-[11px] text-zinc-400 transition-colors hover:border-red-500/30 hover:text-red-400"
                            >
                              <Trash2 className="h-3 w-3" />
                              {zh ? "删除" : "Drop"}
                            </button>
                          ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <form
              onSubmit={(e) => void handleChangePassword(e)}
              className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ox-divider)] bg-zinc-950/50 px-4 py-2.5"
            >
              <span className="text-[11px] text-zinc-500">
                {zh
                  ? `修改当前账号 (${user || defaultUser}) 密码：`
                  : `Change password for (${user || defaultUser}):`}
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="password"
                  value={newPassInput}
                  onChange={(e) => setNewPassInput(e.target.value)}
                  placeholder={zh ? "新密码" : "New password"}
                  className="oxenv-input h-7 w-44 font-mono"
                />
                <button type="submit" className="oxenv-btn-quiet">
                  {zh ? "更新密码" : "Update"}
                </button>
              </div>
            </form>
          </section>

          {/* SQL Query Console */}
          <section className="oxenv-card space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <span className="text-[13px] font-semibold text-zinc-100">
                  {zh ? "SQL 查询" : "SQL Console"}
                </span>
                <span className="rounded-md border border-[var(--ox-surface-border)] bg-zinc-950/60 px-2 py-0.5 font-mono text-[11px] text-zinc-400">
                  {selectedDb}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleRunSql()}
                disabled={runningSql}
                className="oxenv-btn-quiet gap-1"
              >
                <Play className="h-3 w-3" />
                {runningSql
                  ? zh
                    ? "执行中..."
                    : "Running..."
                  : zh
                    ? "执行 (Ctrl+Enter)"
                    : "Run (Ctrl+Enter)"}
              </button>
            </div>
            <textarea
              value={sql}
              onChange={(e) => setSql(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  void handleRunSql();
                }
              }}
              rows={3}
              className="oxenv-scroll w-full rounded-lg border border-[var(--ox-input-border)] bg-[var(--ox-input-bg)] p-3 font-mono text-xs text-zinc-100 outline-none focus:border-[var(--ox-active-bar)]"
            />
            {queryResult && (
              <div className="oxenv-scroll max-h-72 overflow-auto rounded-lg border border-[var(--ox-surface-border)] bg-zinc-950/60">
                {queryResult.columns.length > 0 &&
                queryResult.rows.length > 0 ? (
                  <table className="w-full text-left font-mono text-[11px]">
                    <thead className="sticky top-0 border-b border-[var(--ox-divider)] bg-[var(--ox-surface)] text-zinc-400">
                      <tr>
                        {queryResult.columns.map((c, idx) => (
                          <th key={idx} className="whitespace-nowrap px-3 py-2 font-medium">
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--ox-divider)] text-zinc-200">
                      {queryResult.rows.map((row, rIdx) => (
                        <tr key={rIdx}>
                          {row.map((cell, cIdx) => (
                            <td
                              key={cIdx}
                              className="max-w-xs truncate whitespace-nowrap px-3 py-1.5"
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <pre className="whitespace-pre-wrap p-3 font-mono text-[11px] text-zinc-300">
                    {queryResult.raw || (zh ? "执行成功（无返回行）。" : "OK (no rows returned).")}
                  </pre>
                )}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
