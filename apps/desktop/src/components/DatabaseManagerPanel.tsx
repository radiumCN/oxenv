import { useState } from "react";
import {
  Check,
  Clock,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Play,
  Plus,
  RefreshCw,
  Search,
  Table2,
  Trash2,
} from "lucide-react";
import { api } from "../lib/api";
import type { DatabaseEntry, QueryResult, SqlConnection } from "../types";
import type { Locale } from "../i18n";

function quoteIdent(serviceId: "mysql" | "mariadb" | "postgres", ident: string) {
  return serviceId === "postgres" ? `"${ident.replace(/"/g, '""')}"` : `\`${ident.replace(/`/g, "``")}\``;
}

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
  const historyKey = `oxenv.db_hist.${serviceId}`;

  const [host, setHost] = useState<string>(() => {
    try {
      return JSON.parse(localStorage.getItem(storageKey) || "{}").host || "127.0.0.1";
    } catch {
      return "127.0.0.1";
    }
  });
  const [port, setPort] = useState<string>(() => {
    try {
      return String(JSON.parse(localStorage.getItem(storageKey) || "{}").port || defaultPort);
    } catch {
      return String(defaultPort);
    }
  });
  const [user, setUser] = useState<string>(() => {
    try {
      return JSON.parse(localStorage.getItem(storageKey) || "{}").user || defaultUser;
    } catch {
      return defaultUser;
    }
  });
  const [password, setPassword] = useState<string>("");
  const [showPw, setShowPw] = useState<boolean>(false);

  const [initUser, setInitUser] = useState<string>(defaultUser);
  const [initPw, setInitPw] = useState<string>("");
  const [showInit, setShowInit] = useState<boolean>(false);
  const [initializing, setInitializing] = useState<boolean>(false);

  const [databases, setDatabases] = useState<DatabaseEntry[]>([]);
  const [connected, setConnected] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [newDbName, setNewDbName] = useState<string>("");
  const [confirmDrop, setConfirmDrop] = useState<string | null>(null);

  const [selectedDb, setSelectedDb] = useState<string>(
    isPg ? "postgres" : "information_schema"
  );
  const [tables, setTables] = useState<string[]>([]);
  const [tablesLoading, setTablesLoading] = useState<boolean>(false);
  const [tableFilter, setTableFilter] = useState<string>("");
  const [selectedTable, setSelectedTable] = useState<string | null>(null);

  const [sql, setSql] = useState<string>(
    isPg
      ? "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;"
      : "SHOW TABLES;"
  );
  const [queryResult, setQueryResult] = useState<QueryResult | null>(null);
  const [queryMs, setQueryMs] = useState<number | null>(null);
  const [resultFilter, setResultFilter] = useState<string>("");
  const [runningSql, setRunningSql] = useState<boolean>(false);
  const [copiedCsv, setCopiedCsv] = useState<boolean>(false);
  const [history, setHistory] = useState<string[]>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(historyKey) || "[]");
      return Array.isArray(parsed) ? parsed.slice(0, 12) : [];
    } catch {
      return [];
    }
  });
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

  const pushHistory = (stmt: string) => {
    const clean = stmt.trim();
    if (!clean) return;
    setHistory((prev) => {
      const next = [clean, ...prev.filter((x) => x !== clean)].slice(0, 10);
      try {
        localStorage.setItem(historyKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const loadTables = async (dbName: string, conn?: SqlConnection) => {
    setTablesLoading(true);
    setSelectedDb(dbName);
    setSelectedTable(null);
    setTableFilter("");
    try {
      const listSql = isPg
        ? "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;"
        : "SHOW TABLES;";
      const res = await api.dbQuery(serviceId, conn ?? makeConn(), dbName, listSql);
      const names = res.rows
        .map((r) => (r[0] ?? "").trim())
        .filter(Boolean);
      setTables(names);
    } catch (err) {
      setTables([]);
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setTablesLoading(false);
    }
  };

  const runSqlText = async (statement: string, dbName = selectedDb) => {
    const clean = statement.trim();
    if (!clean) return;
    setSql(clean);
    setRunningSql(true);
    setResultFilter("");
    onError(null);
    const t0 = performance.now();
    try {
      const res = await api.dbQuery(serviceId, makeConn(), dbName, clean);
      setQueryResult(res);
      setQueryMs(Math.round(performance.now() - t0));
      pushHistory(clean);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setRunningSql(false);
    }
  };

  const previewTable = async (tableName: string) => {
    setSelectedTable(tableName);
    const q = quoteIdent(serviceId, tableName);
    await runSqlText(`SELECT * FROM ${q} LIMIT 100;`, selectedDb);
  };

  const describeTable = async (tableName: string) => {
    const stmt = isPg
      ? `SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema = 'public' AND table_name = '${tableName.replace(/'/g, "''")}' ORDER BY ordinal_position;`
      : `DESCRIBE ${quoteIdent(serviceId, tableName)};`;
    await runSqlText(stmt, selectedDb);
  };

  const countTable = async (tableName: string) => {
    const q = quoteIdent(serviceId, tableName);
    await runSqlText(`SELECT COUNT(*) AS row_count FROM ${q};`, selectedDb);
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
      setShowInit(false);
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
      const conn = makeConn();
      const list = await api.dbListDatabases(serviceId, conn);
      setDatabases(list);
      setConnected(true);
      const nextDb =
        list.find((d) => d.name === selectedDb)?.name ??
        list.find((d) => !d.is_system)?.name ??
        list[0]?.name;
      if (nextDb) {
        await loadTables(nextDb, conn);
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
      setSelectedDb(name);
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
        zh
          ? `已更新账号 ${user || defaultUser} 的密码。`
          : `Updated password for ${user || defaultUser}.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    }
  };

  const buildCsv = () => {
    if (!queryResult) return "";
    const esc = (v: string) =>
      /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
    return [
      queryResult.columns.map(esc).join(","),
      ...filteredRows.map((r) => r.map(esc).join(",")),
    ].join("\n");
  };

  const handleCopyCsv = async () => {
    const csv = buildCsv();
    if (!csv) return;
    try {
      await navigator.clipboard.writeText(csv);
      setCopiedCsv(true);
      window.setTimeout(() => setCopiedCsv(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleDownloadCsv = () => {
    const csv = buildCsv();
    if (!csv) return;
    const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${selectedDb}-${selectedTable ?? "query"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const visibleTables = tables.filter((t) =>
    t.toLowerCase().includes(tableFilter.trim().toLowerCase())
  );
  const filteredRows = (queryResult?.rows ?? []).filter((row) => {
    const q = resultFilter.trim().toLowerCase();
    if (!q) return true;
    return row.some((c) => c.toLowerCase().includes(q));
  });

  return (
    <div className="max-w-5xl space-y-4">
      {/* Connection Bar */}
      <section className="oxenv-card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-zinc-100">
            <Database className="h-3.5 w-3.5 text-zinc-400" />
            {zh ? "数据库连接" : "Database Connection"}
          </div>
          <div className="flex items-center gap-2">
            {connected && (
              <span className="oxenv-badge-running inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--ox-running)]" />
                {zh ? `${databases.length} 库` : `${databases.length} DBs`}
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowInit((v) => !v)}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--ox-surface-border)] px-2.5 text-[11px] font-medium text-zinc-400 transition-colors hover:text-zinc-100"
            >
              <KeyRound className="h-3 w-3" />
              {zh ? "初始化账号密码" : "Init Credentials"}
            </button>
          </div>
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
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleConnect();
              }}
              placeholder={zh ? "密码" : "Password"}
              className="oxenv-input w-full pr-8 font-mono"
            />
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200"
              aria-label="Toggle password"
            >
              {showPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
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

        {(showInit || !connected) && (
          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--ox-divider)] pt-3">
            <span className="text-[11px] text-zinc-500">
              {zh ? "托管实例初始化：" : "Init managed cluster:"}
            </span>
            <input
              value={isPg ? initUser : "root"}
              disabled={!isPg}
              onChange={(e) => setInitUser(e.target.value)}
              className="oxenv-input h-7 w-28 font-mono disabled:opacity-60"
            />
            <input
              type={showPw ? "text" : "password"}
              value={initPw}
              onChange={(e) => setInitPw(e.target.value)}
              placeholder={zh ? "初始密码（可选）" : "Initial password (optional)"}
              className="oxenv-input h-7 min-w-[180px] flex-1 font-mono"
            />
            <button
              type="button"
              onClick={() => void handleInit()}
              disabled={initializing}
              className="oxenv-btn-quiet"
            >
              {initializing
                ? zh ? "初始化中..." : "Initializing..."
                : zh ? "初始化并设密" : "Init & Set Password"}
            </button>
          </div>
        )}
      </section>

      {connected && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left Explorer: Databases + Tables */}
          <aside className="oxenv-card flex max-h-[640px] flex-col overflow-hidden lg:col-span-4">
            {/* Databases */}
            <div className="border-b border-[var(--ox-divider)] p-3">
              <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                <span>{zh ? "数据库" : "Databases"}</span>
                <span>{databases.length}</span>
              </div>
              <form
                onSubmit={(e) => void handleCreateDb(e)}
                className="flex items-center gap-1.5"
              >
                <input
                  value={newDbName}
                  onChange={(e) => setNewDbName(e.target.value)}
                  placeholder={zh ? "新建数据库..." : "New database..."}
                  className="oxenv-input h-7 flex-1 font-mono"
                />
                <button type="submit" className="oxenv-btn-quiet px-2" title={zh ? "新建" : "Create"}>
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>

            <div className="oxenv-scroll max-h-48 divide-y divide-[var(--ox-divider)] overflow-y-auto border-b border-[var(--ox-divider)]">
              {databases.map((db) => (
                <div
                  key={db.name}
                  className={`flex items-center justify-between gap-2 px-3 py-1.5 text-xs transition-colors hover:bg-[var(--ox-hover)] ${
                    selectedDb === db.name ? "bg-[var(--ox-hover)] font-medium text-zinc-100" : "text-zinc-300"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void loadTables(db.name)}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
                  >
                    <Database className="h-3 w-3 shrink-0 text-zinc-500" />
                    <span className="truncate font-mono">{db.name}</span>
                    {db.is_system && (
                      <span className="shrink-0 rounded border border-[var(--ox-surface-border)] px-1 text-[9px] text-zinc-500">
                        sys
                      </span>
                    )}
                  </button>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="font-mono text-[10px] text-zinc-500">
                      {db.size ?? ""}
                    </span>
                    {!db.is_system &&
                      (confirmDrop === db.name ? (
                        <button
                          type="button"
                          onClick={() => void handleDropDb(db.name)}
                          className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-medium text-white"
                        >
                          {zh ? "删" : "OK"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDrop(db.name)}
                          className="text-zinc-500 hover:text-red-400"
                          title={zh ? "删除数据库" : "Drop database"}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Tables inside selected DB */}
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex items-center justify-between gap-2 border-b border-[var(--ox-divider)] px-3 py-2">
                <span className="truncate text-[11px] font-semibold text-zinc-400">
                  <span className="font-mono text-zinc-200">{selectedDb}</span>{" "}
                  · {tables.length} {zh ? "张表" : "tables"}
                </span>
                <button
                  type="button"
                  onClick={() => void loadTables(selectedDb)}
                  className="text-zinc-500 hover:text-zinc-200"
                  title={zh ? "刷新表" : "Refresh tables"}
                >
                  <RefreshCw className={`h-3 w-3 ${tablesLoading ? "animate-spin" : ""}`} />
                </button>
              </div>
              <div className="border-b border-[var(--ox-divider)] p-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-zinc-500" />
                  <input
                    value={tableFilter}
                    onChange={(e) => setTableFilter(e.target.value)}
                    placeholder={zh ? "筛选表名..." : "Filter tables..."}
                    className="oxenv-input h-7 w-full pl-7 font-mono"
                  />
                </div>
              </div>
              <div className="oxenv-scroll min-h-[120px] flex-1 divide-y divide-[var(--ox-divider)] overflow-y-auto">
                {tablesLoading ? (
                  <div className="p-4 text-center text-xs text-zinc-500">
                    {zh ? "加载表结构..." : "Loading tables..."}
                  </div>
                ) : visibleTables.length === 0 ? (
                  <div className="p-4 text-center text-xs text-zinc-500">
                    {zh ? "暂无数据表" : "No tables found"}
                  </div>
                ) : (
                  visibleTables.map((tbl) => (
                    <button
                      key={tbl}
                      type="button"
                      onClick={() => void previewTable(tbl)}
                      className={`flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left font-mono text-xs transition-colors hover:bg-[var(--ox-hover)] ${
                        selectedTable === tbl
                          ? "bg-[var(--ox-hover)] font-medium text-zinc-100"
                          : "text-zinc-300"
                      }`}
                    >
                      <Table2 className="h-3 w-3 shrink-0 text-zinc-500" />
                      <span className="truncate">{tbl}</span>
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* Compact Change Password footer */}
            <form
              onSubmit={(e) => void handleChangePassword(e)}
              className="flex items-center gap-1.5 border-t border-[var(--ox-divider)] bg-zinc-950/50 p-2.5"
            >
              <input
                type="password"
                value={newPassInput}
                onChange={(e) => setNewPassInput(e.target.value)}
                placeholder={zh ? `改 ${user || defaultUser} 密码` : `New ${user || defaultUser} pw`}
                className="oxenv-input h-7 flex-1 font-mono"
              />
              <button type="submit" className="oxenv-btn-quiet px-2.5">
                {zh ? "修改" : "Set"}
              </button>
            </form>
          </aside>

          {/* Right Workspace: Quick Actions + SQL Editor + Result Grid */}
          <div className="flex min-w-0 flex-col gap-4 lg:col-span-8">
            <section className="oxenv-card space-y-2.5 p-3.5">
              {/* Quick query chips */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {selectedTable ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void previewTable(selectedTable)}
                        className="oxenv-btn-quiet h-6 px-2 text-[11px]"
                      >
                        SELECT 100
                      </button>
                      <button
                        type="button"
                        onClick={() => void describeTable(selectedTable)}
                        className="oxenv-btn-quiet h-6 px-2 text-[11px]"
                      >
                        {zh ? "表结构" : "Schema"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void countTable(selectedTable)}
                        className="oxenv-btn-quiet h-6 px-2 text-[11px]"
                      >
                        COUNT(*)
                      </button>
                    </>
                  ) : (
                    <span className="text-[11px] text-zinc-500">
                      {zh
                        ? "点左侧表名可一键预览前 100 行，或直接编写 SQL："
                        : "Click a table on the left to preview, or run custom SQL:"}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void runSqlText(sql)}
                  disabled={runningSql}
                  className="inline-flex h-7 items-center gap-1 rounded-md bg-orange-500 px-3 text-xs font-medium text-zinc-950 disabled:opacity-50"
                >
                  <Play className="h-3 w-3" />
                  {runningSql
                    ? zh ? "执行中" : "Running"
                    : zh ? "执行 (Ctrl+Enter)" : "Run (Ctrl+Enter)"}
                </button>
              </div>

              <textarea
                value={sql}
                onChange={(e) => setSql(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                    e.preventDefault();
                    void runSqlText(sql);
                  }
                }}
                rows={4}
                className="oxenv-scroll w-full rounded-lg border border-[var(--ox-input-border)] bg-[var(--ox-input-bg)] p-3 font-mono text-xs leading-relaxed text-zinc-100 outline-none focus:border-[var(--ox-active-bar)]"
              />

              {/* Recent query history */}
              {history.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Clock className="h-3 w-3 shrink-0 text-zinc-500" />
                  {history.slice(0, 4).map((h, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setSql(h)}
                      title={h}
                      className="max-w-[180px] cursor-pointer truncate rounded border border-[var(--ox-surface-border)] bg-zinc-950/50 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400 hover:text-zinc-100"
                    >
                      {h}
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Result Data Grid */}
            <section className="oxenv-card flex min-h-[260px] flex-col overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ox-divider)] px-3.5 py-2">
                <div className="flex items-center gap-2 text-[11px] text-zinc-400">
                  <span className="font-semibold text-zinc-200">
                    {zh ? "查询结果" : "Results"}
                  </span>
                  {queryResult && (
                    <span className="font-mono text-zinc-500">
                      {filteredRows.length}
                      {resultFilter ? ` / ${queryResult.rows.length}` : ""}{" "}
                      {zh ? "行" : "rows"}
                      {queryMs !== null ? ` · ${queryMs} ms` : ""}
                    </span>
                  )}
                </div>
                {queryResult && queryResult.rows.length > 0 && (
                  <div className="flex items-center gap-1.5">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-zinc-500" />
                      <input
                        value={resultFilter}
                        onChange={(e) => setResultFilter(e.target.value)}
                        placeholder={zh ? "过滤结果..." : "Filter rows..."}
                        className="oxenv-input h-6 w-32 pl-6 text-[11px]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyCsv()}
                      className="oxenv-btn-quiet h-6 gap-1 px-2 text-[11px]"
                      title="Copy CSV"
                    >
                      {copiedCsv ? <Check className="h-3 w-3 text-[var(--ox-running)]" /> : <Copy className="h-3 w-3" />}
                      CSV
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadCsv}
                      className="oxenv-btn-quiet h-6 px-2 text-[11px]"
                      title={zh ? "导出 CSV" : "Export CSV"}
                    >
                      <Download className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>

              <div className="oxenv-scroll max-h-96 flex-1 overflow-auto bg-zinc-950/35">
                {!queryResult ? (
                  <div className="flex h-48 items-center justify-center text-xs text-zinc-500">
                    {zh
                      ? "点击左侧数据表或执行 SQL 查看结果"
                      : "Select a table or run a query to see results"}
                  </div>
                ) : queryResult.columns.length > 0 && filteredRows.length > 0 ? (
                  <table className="w-full border-collapse text-left font-mono text-[11px]">
                    <thead className="sticky top-0 z-10 border-b border-[var(--ox-divider)] bg-[var(--ox-surface)] text-zinc-400">
                      <tr>
                        <th className="w-10 border-r border-[var(--ox-divider)] px-2.5 py-2 text-right font-normal text-zinc-500">
                          #
                        </th>
                        {queryResult.columns.map((c, idx) => (
                          <th
                            key={idx}
                            className="whitespace-nowrap border-r border-[var(--ox-divider)] px-3 py-2 font-semibold text-zinc-200 last:border-r-0"
                          >
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--ox-divider)] text-zinc-200">
                      {filteredRows.map((row, rIdx) => (
                        <tr key={rIdx} className="hover:bg-[var(--ox-hover)]">
                          <td className="border-r border-[var(--ox-divider)] px-2.5 py-1.5 text-right tabular-nums text-zinc-500">
                            {rIdx + 1}
                          </td>
                          {row.map((cell, cIdx) => {
                            const isNull = cell === "NULL" || cell === "\\N";
                            return (
                              <td
                                key={cIdx}
                                title={cell}
                                className={`max-w-[260px] truncate whitespace-nowrap border-r border-[var(--ox-divider)] px-3 py-1.5 last:border-r-0 ${
                                  isNull ? "italic text-zinc-500" : ""
                                }`}
                              >
                                {isNull ? "NULL" : cell}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <pre className="whitespace-pre-wrap p-4 font-mono text-[11px] text-zinc-400">
                    {queryResult.raw || (zh ? "执行成功（0 行）。" : "OK (0 rows).")}
                  </pre>
                )}
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
