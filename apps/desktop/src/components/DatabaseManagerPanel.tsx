import { useEffect, useState } from "react";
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
  Settings2,
  Table2,
  Trash2,
  X,
} from "lucide-react";
import { Select } from "./Select";
import { api } from "../lib/api";
import type { DatabaseEntry, QueryResult, SqlConnection } from "../types";
import type { Locale } from "../i18n";

function quoteIdent(serviceId: "mysql" | "mariadb" | "postgres", ident: string) {
  return serviceId === "postgres"
    ? `"${ident.replace(/"/g, '""')}"`
    : `\`${ident.replace(/`/g, "``")}\``;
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
  const [password, setPassword] = useState<string>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
      return saved.rememberPassword ? saved.password || "" : "";
    } catch {
      return "";
    }
  });
  const [rememberPassword, setRememberPassword] = useState<boolean>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
      return saved.rememberPassword ?? true;
    } catch {
      return true;
    }
  });
  const [showPw, setShowPw] = useState<boolean>(false);

  const [showConnPanel, setShowConnPanel] = useState<boolean>(false);
  const [showInit, setShowInit] = useState<boolean>(false);
  const [showNewDb, setShowNewDb] = useState<boolean>(false);
  const [showPassForm, setShowPassForm] = useState<boolean>(false);

  const [initUser, setInitUser] = useState<string>(defaultUser);
  const [initPw, setInitPw] = useState<string>("");
  const [initializing, setInitializing] = useState<boolean>(false);

  const [databases, setDatabases] = useState<DatabaseEntry[]>([]);
  const [connected, setConnected] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [newDbName, setNewDbName] = useState<string>("");
  const [confirmDrop, setConfirmDrop] = useState<boolean>(false);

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
  const [mutating, setMutating] = useState<boolean>(false);
  const [cellPreview, setCellPreview] = useState<{
    column: string;
    value: string;
  } | null>(null);
  const [copiedCell, setCopiedCell] = useState<boolean>(false);

  const zh = locale === "zh";

  const makeConn = (overridePw?: string, markAutoConnect?: boolean): SqlConnection => {
    const parsedPort = Number(port) || defaultPort;
    const pw = overridePw ?? password;
    try {
      const prev = JSON.parse(localStorage.getItem(storageKey) || "{}");
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          host: host.trim(),
          port: parsedPort,
          user: user.trim(),
          rememberPassword,
          password: rememberPassword ? pw : "",
          autoConnect: rememberPassword
            ? (markAutoConnect ?? prev.autoConnect ?? false)
            : false,
        })
      );
    } catch {
      // ignore storage errors
    }
    return {
      host: host.trim() || "127.0.0.1",
      port: parsedPort,
      user: user.trim() || defaultUser,
      password: pw,
    };
  };

  useEffect(() => {
    if (!confirmDrop) return;
    const timer = window.setTimeout(() => setConfirmDrop(false), 3000);
    return () => window.clearTimeout(timer);
  }, [confirmDrop]);

  // Silently reconnect on mount when the user previously connected with Remember Password.
  useEffect(() => {
    let cancelled = false;
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
      if (!saved.autoConnect || !saved.rememberPassword) return;
      const conn: SqlConnection = {
        host: saved.host || "127.0.0.1",
        port: Number(saved.port) || defaultPort,
        user: saved.user || defaultUser,
        password: saved.password || "",
      };
      setLoading(true);
      api
        .dbListDatabases(serviceId, conn)
        .then(async (list) => {
          if (cancelled) return;
          setDatabases(list);
          setConnected(true);
          const nextDb =
            list.find((d) => !d.is_system)?.name ?? list[0]?.name;
          if (nextDb) {
            await loadTables(nextDb, conn);
          }
        })
        .catch(() => {
          // Stay quietly on the connection card if the server is stopped.
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    } catch {
      // ignore
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serviceId]);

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
    setConfirmDrop(false);
    try {
      const listSql = isPg
        ? "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;"
        : "SHOW TABLES;";
      const res = await api.dbQuery(serviceId, conn ?? makeConn(), dbName, listSql);
      setTables(res.rows.map((r) => (r[0] ?? "").trim()).filter(Boolean));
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
    await runSqlText(
      `SELECT * FROM ${quoteIdent(serviceId, tableName)} LIMIT 100;`,
      selectedDb
    );
  };

  const describeTable = async (tableName: string) => {
    const stmt = isPg
      ? `SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema = 'public' AND table_name = '${tableName.replace(/'/g, "''")}' ORDER BY ordinal_position;`
      : `DESCRIBE ${quoteIdent(serviceId, tableName)};`;
    await runSqlText(stmt, selectedDb);
  };

  const countTable = async (tableName: string) => {
    await runSqlText(
      `SELECT COUNT(*) AS row_count FROM ${quoteIdent(serviceId, tableName)};`,
      selectedDb
    );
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
          ? `实例初始化成功（${dir}），已设置账号密码。启动服务后即可连接。`
          : `Initialized (${dir}) with credentials. Start the service to connect.`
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
      const conn = makeConn(undefined, true);
      const list = await api.dbListDatabases(serviceId, conn);
      setDatabases(list);
      setConnected(true);
      setShowConnPanel(false);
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
    if (!name || mutating) return;
    setMutating(true);
    onError(null);
    onNotice(null);
    try {
      await api.dbCreateDatabase(serviceId, makeConn(), name);
      setNewDbName("");
      setShowNewDb(false);
      setSelectedDb(name);
      onNotice(zh ? `已创建数据库：${name}` : `Created database: ${name}`);
      await handleConnect();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setMutating(false);
    }
  };

  const handleDropCurrentDb = async () => {
    if (!selectedDb || mutating) return;
    setMutating(true);
    onError(null);
    onNotice(null);
    try {
      await api.dbDropDatabase(serviceId, makeConn(), selectedDb);
      setConfirmDrop(false);
      onNotice(zh ? `已删除数据库：${selectedDb}` : `Dropped database: ${selectedDb}`);
      await handleConnect();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setMutating(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPassInput || mutating) return;
    setMutating(true);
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
      makeConn(newPassInput, true);
      setNewPassInput("");
      setShowPassForm(false);
      onNotice(
        zh
          ? `已更新账号 ${user || defaultUser} 的密码。`
          : `Updated password for ${user || defaultUser}.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setMutating(false);
    }
  };

  const currentDbMeta = databases.find((d) => d.name === selectedDb);
  const visibleTables = tables.filter((t) =>
    t.toLowerCase().includes(tableFilter.trim().toLowerCase())
  );
  const filteredRows = (queryResult?.rows ?? []).filter((row) => {
    const q = resultFilter.trim().toLowerCase();
    if (!q) return true;
    return row.some((c) => c.toLowerCase().includes(q));
  });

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

  // Disconnected view: clean centered connection card
  if (!connected) {
    return (
      <div className="max-w-2xl space-y-4">
        <section className="oxenv-card space-y-4 p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <Database className="h-4 w-4 text-zinc-400" />
              {zh ? "连接数据库" : "Connect to Server"}
            </div>
            <button
              type="button"
              onClick={() => setShowInit((v) => !v)}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--ox-surface-border)] px-2.5 text-[11px] font-medium text-zinc-400 transition-colors hover:text-zinc-100"
            >
              <KeyRound className="h-3 w-3" />
              {zh ? "初始化实例与密码" : "Init Credentials"}
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            <input
              value={host}
              onChange={(e) => setHost(e.target.value)}
              placeholder="127.0.0.1"
              className="oxenv-input font-mono sm:col-span-4"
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
            <div className="relative sm:col-span-4">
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
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200"
              >
                {showPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-zinc-400">
              <input
                type="checkbox"
                checked={rememberPassword}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setRememberPassword(checked);
                  if (!checked) {
                    try {
                      const prev = JSON.parse(localStorage.getItem(storageKey) || "{}");
                      localStorage.setItem(
                        storageKey,
                        JSON.stringify({ ...prev, rememberPassword: false, password: "" })
                      );
                    } catch {
                      // ignore
                    }
                  }
                }}
              />
              {zh ? "记住密码（仅存于本机）" : "Remember password locally"}
            </label>
            <button
              type="button"
              onClick={() => void handleConnect()}
              disabled={loading}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-orange-500 px-4 text-xs font-medium text-zinc-950 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              {zh ? "连接数据库" : "Connect"}
            </button>
          </div>
          {showInit && (
            <div className="flex flex-wrap items-center gap-2 border-t border-[var(--ox-divider)] pt-3.5">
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
      </div>
    );
  }

  // Connected IDE Workbench (pure Flex height chain — no magic calc, no double scrollbar)
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden">
      {/* Compact single-line status bar */}
      <div className="oxenv-card flex shrink-0 flex-wrap items-center justify-between gap-2 px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-2 text-xs">
          <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--ox-running)]" />
          <span className="truncate font-mono text-zinc-200">
            {user || defaultUser}@{host}:{port}
          </span>
          <span className="text-zinc-500">·</span>
          <span className="text-[11px] text-zinc-500">
            {databases.length} {zh ? "库" : "DBs"}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setShowConnPanel((v) => !v);
              setShowPassForm(false);
              setShowInit(false);
            }}
            className="inline-flex h-6 items-center gap-1 rounded-md border border-transparent px-2 text-[11px] text-zinc-400 transition-colors hover:bg-[var(--ox-hover)] hover:text-zinc-100"
          >
            <Settings2 className="h-3 w-3" />
            {zh ? "连接" : "Connection"}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowPassForm((v) => !v);
              setShowConnPanel(false);
              setShowInit(false);
            }}
            className="inline-flex h-6 items-center gap-1 rounded-md border border-transparent px-2 text-[11px] text-zinc-400 transition-colors hover:bg-[var(--ox-hover)] hover:text-zinc-100"
          >
            <KeyRound className="h-3 w-3" />
            {zh ? "改密码" : "Password"}
          </button>
          <button
            type="button"
            onClick={() => void handleConnect()}
            disabled={loading}
            className="inline-flex h-6 items-center gap-1 rounded-md border border-transparent px-2 text-[11px] text-zinc-400 transition-colors hover:bg-[var(--ox-hover)] hover:text-zinc-100"
            title={zh ? "刷新数据库" : "Refresh"}
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Collapsible Connection / Password strips */}
      {showConnPanel && (
        <div className="oxenv-card grid shrink-0 grid-cols-1 gap-2 p-2.5 sm:grid-cols-12">
          <input value={host} onChange={(e) => setHost(e.target.value)} className="oxenv-input h-7 font-mono sm:col-span-3" />
          <input value={port} onChange={(e) => setPort(e.target.value)} className="oxenv-input h-7 font-mono sm:col-span-2" />
          <input value={user} onChange={(e) => setUser(e.target.value)} className="oxenv-input h-7 font-mono sm:col-span-2" />
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={zh ? "密码" : "Password"} className="oxenv-input h-7 font-mono sm:col-span-3" />
          <button type="button" onClick={() => void handleConnect()} className="oxenv-btn-quiet sm:col-span-2">
            {zh ? "重新连接" : "Reconnect"}
          </button>
        </div>
      )}
      {showPassForm && (
        <form onSubmit={(e) => void handleChangePassword(e)} className="oxenv-card flex shrink-0 flex-wrap items-center gap-2 p-2.5">
          <span className="text-[11px] text-zinc-400">
            {zh ? `更新 ${user || defaultUser} 密码：` : `New password for ${user || defaultUser}:`}
          </span>
          <input type="password" value={newPassInput} onChange={(e) => setNewPassInput(e.target.value)} placeholder={zh ? "输入新密码" : "New password"} className="oxenv-input h-7 w-52 font-mono" />
          <button type="submit" className="oxenv-btn-quiet">{zh ? "保存" : "Update"}</button>
        </form>
      )}

      {/* Main Split IDE Workbench */}
      <div className="flex min-h-0 flex-1 gap-2.5 overflow-hidden">
        {/* Left Pane: DB Dropdown + Tall Borderless Table Explorer */}
        <aside className="oxenv-card flex w-60 shrink-0 flex-col overflow-hidden">
          <div className="space-y-2 border-b border-[var(--ox-divider)] p-2.5">
            <div className="flex items-center gap-1.5">
              <div className="min-w-0 flex-1">
                <Select<string>
                  value={selectedDb}
                  onChange={(dbName) => void loadTables(dbName)}
                  className="w-full"
                  options={databases.map((db) => ({
                    value: db.name,
                    label: db.size ? `${db.name} (${db.size})` : db.name,
                  }))}
                />
              </div>
              <button
                type="button"
                onClick={() => setShowNewDb((v) => !v)}
                className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[var(--ox-input-border)] bg-[var(--ox-surface)] text-zinc-400 transition-colors hover:text-zinc-100"
                title={zh ? "新建数据库" : "Create database"}
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              {currentDbMeta && !currentDbMeta.is_system && (
                confirmDrop ? (
                  <button
                    type="button"
                    onClick={() => void handleDropCurrentDb()}
                    className="h-8 shrink-0 rounded-lg bg-red-600 px-2 text-[11px] font-medium text-white"
                  >
                    {zh ? "删" : "OK"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDrop(true)}
                    className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[var(--ox-input-border)] bg-[var(--ox-surface)] text-zinc-400 transition-colors hover:border-red-500/30 hover:text-red-400"
                    title={zh ? "删除当前库" : "Drop current database"}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )
              )}
            </div>

            {showNewDb && (
              <form onSubmit={(e) => void handleCreateDb(e)} className="flex gap-1.5">
                <input
                  value={newDbName}
                  onChange={(e) => setNewDbName(e.target.value)}
                  placeholder={zh ? "新库名..." : "DB name..."}
                  className="oxenv-input h-7 flex-1 font-mono"
                />
                <button type="submit" className="oxenv-btn-quiet px-2">
                  {zh ? "建" : "Add"}
                </button>
              </form>
            )}

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-zinc-500" />
              <input
                value={tableFilter}
                onChange={(e) => setTableFilter(e.target.value)}
                placeholder={zh ? `筛选 ${tables.length} 张表...` : `Filter ${tables.length} tables...`}
                className="oxenv-input h-7 w-full pl-7 font-mono"
              />
            </div>
          </div>

          {/* Borderless compact table list */}
          <div className="oxenv-scroll min-h-0 flex-1 overflow-y-auto p-1.5">
            {tablesLoading ? (
              <div className="p-4 text-center text-xs text-zinc-500">
                {zh ? "加载中..." : "Loading..."}
              </div>
            ) : visibleTables.length === 0 ? (
              <div className="p-4 text-center text-xs text-zinc-500">
                {zh ? "无匹配数据表" : "No tables"}
              </div>
            ) : (
              visibleTables.map((tbl) => (
                <button
                  key={tbl}
                  type="button"
                  onClick={() => void previewTable(tbl)}
                  title={tbl}
                  className={`flex h-7 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-left font-mono text-[11.5px] transition-colors ${
                    selectedTable === tbl
                      ? "bg-[var(--ox-hover)] font-medium text-zinc-100"
                      : "text-zinc-400 hover:bg-[var(--ox-hover)] hover:text-zinc-100"
                  }`}
                >
                  <Table2 className="h-3 w-3 shrink-0 opacity-70" />
                  <span className="truncate">{tbl}</span>
                </button>
              ))
            )}
          </div>
        </aside>

        {/* Right Pane: Compact SQL Editor + Full-Height Data Grid */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2.5 overflow-hidden">
          <section className="oxenv-card flex shrink-0 flex-col gap-2 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {selectedTable ? (
                  <>
                    <button type="button" onClick={() => void previewTable(selectedTable)} className="oxenv-btn-quiet h-6 px-2 text-[11px]">
                      SELECT 100
                    </button>
                    <button type="button" onClick={() => void describeTable(selectedTable)} className="oxenv-btn-quiet h-6 px-2 text-[11px]">
                      {zh ? "表结构" : "Schema"}
                    </button>
                    <button type="button" onClick={() => void countTable(selectedTable)} className="oxenv-btn-quiet h-6 px-2 text-[11px]">
                      COUNT(*)
                    </button>
                  </>
                ) : (
                  <span className="text-[11px] text-zinc-500">
                    {zh ? "点击左侧表名预览数据，或编写 SQL：" : "Pick a table to preview, or write SQL:"}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => void runSqlText(sql)}
                disabled={runningSql}
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-orange-500 px-3 text-xs font-medium text-zinc-950 disabled:opacity-50"
              >
                <Play className="h-3 w-3" />
                {runningSql ? (zh ? "执行中" : "Running") : zh ? "执行" : "Run"}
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
              rows={2}
              className="oxenv-scroll min-h-[58px] w-full resize-y rounded-lg border border-[var(--ox-input-border)] bg-[var(--ox-input-bg)] px-3 py-2 font-mono text-xs leading-relaxed text-zinc-100 outline-none focus:border-[var(--ox-active-bar)]"
            />

            {history.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-hidden">
                <Clock className="h-3 w-3 shrink-0 text-zinc-500" />
                <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
                  {history.slice(0, 4).map((h, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setSql(h)}
                      title={h}
                      className="max-w-[200px] shrink-0 cursor-pointer truncate rounded border border-[var(--ox-surface-border)] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400 hover:text-zinc-100"
                    >
                      {h}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Full-height Results Grid */}
          <section className="oxenv-card flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--ox-divider)] px-3 py-1.5">
              <div className="flex items-center gap-2 text-[11px] text-zinc-400">
                <span className="font-semibold text-zinc-200">
                  {zh ? "查询结果" : "Results"}
                </span>
                {queryResult && (
                  <span className="font-mono text-zinc-500">
                    {filteredRows.length}
                    {resultFilter ? ` / ${queryResult.rows.length}` : ""} {zh ? "行" : "rows"}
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
                      placeholder={zh ? "过滤..." : "Filter..."}
                      className="oxenv-input h-6 w-32 pl-6 text-[11px]"
                    />
                  </div>
                  <button type="button" onClick={() => void handleCopyCsv()} className="oxenv-btn-quiet h-6 gap-1 px-2 text-[11px]">
                    {copiedCsv ? <Check className="h-3 w-3 text-[var(--ox-running)]" /> : <Copy className="h-3 w-3" />}
                    CSV
                  </button>
                  <button type="button" onClick={handleDownloadCsv} className="oxenv-btn-quiet h-6 px-2 text-[11px]" title={zh ? "导出 CSV" : "Export CSV"}>
                    <Download className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>

            <div className="oxenv-scroll min-h-0 flex-1 overflow-auto bg-zinc-950/30">
              {!queryResult ? (
                <div className="flex h-full items-center justify-center text-xs text-zinc-500">
                  {zh ? "点击左侧表名或按 Ctrl+Enter 执行查询" : "Select a table or press Ctrl+Enter"}
                </div>
              ) : queryResult.columns.length > 0 && filteredRows.length > 0 ? (
                <table className="w-full border-collapse text-left font-mono text-[11px]">
                  <thead className="sticky top-0 z-10 border-b border-[var(--ox-divider)] bg-[var(--ox-surface)] text-zinc-400">
                    <tr>
                      <th className="w-10 border-r border-[var(--ox-divider)] px-2 py-1.5 text-right font-normal text-zinc-500">
                        #
                      </th>
                      {queryResult.columns.map((c, idx) => (
                        <th key={idx} className="whitespace-nowrap border-r border-[var(--ox-divider)] px-3 py-1.5 font-semibold text-zinc-200 last:border-r-0">
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--ox-divider)] text-zinc-200">
                    {filteredRows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-[var(--ox-hover)]">
                        <td className="border-r border-[var(--ox-divider)] px-2 py-1 text-right tabular-nums text-zinc-500">
                          {rIdx + 1}
                        </td>
                        {row.map((cell, cIdx) => {
                          const isNull = cell === "NULL" || cell === "\\N";
                          return (
                            <td
                              key={cIdx}
                              title={cell}
                              onClick={() =>
                                setCellPreview({
                                  column: queryResult.columns[cIdx] ?? `col_${cIdx + 1}`,
                                  value: cell,
                                })
                              }
                              className={`max-w-[260px] cursor-pointer truncate whitespace-nowrap border-r border-[var(--ox-divider)] px-3 py-1 last:border-r-0 hover:bg-[var(--ox-active-bg)] ${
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
                <div className="flex h-full items-center justify-center p-4 font-mono text-xs text-zinc-500">
                  {queryResult.raw || (zh ? "执行成功（0 行）" : "OK (0 rows)")}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Cell value inspector modal */}
      {cellPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-6 backdrop-blur-[2px]"
          onClick={() => setCellPreview(null)}
        >
          <div
            className="oxenv-card flex max-h-[75vh] w-full max-w-2xl flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--ox-divider)] px-4 py-2.5">
              <span className="font-mono text-xs font-semibold text-zinc-100">
                {cellPreview.column}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(cellPreview.value);
                      setCopiedCell(true);
                      window.setTimeout(() => setCopiedCell(false), 1500);
                    } catch {
                      // ignore
                    }
                  }}
                  className="oxenv-btn-quiet h-6 gap-1 px-2 text-[11px]"
                >
                  {copiedCell ? <Check className="h-3 w-3 text-[var(--ox-running)]" /> : <Copy className="h-3 w-3" />}
                  {zh ? "复制" : "Copy"}
                </button>
                <button
                  type="button"
                  onClick={() => setCellPreview(null)}
                  className="rounded p-1 text-zinc-400 hover:bg-[var(--ox-hover)] hover:text-zinc-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <pre className="oxenv-scroll flex-1 select-text overflow-auto whitespace-pre-wrap break-all bg-[var(--ox-input-bg)] p-4 font-mono text-xs leading-relaxed text-zinc-100">
              {(() => {
                const t = cellPreview.value.trim();
                if (t.startsWith("{") || t.startsWith("[")) {
                  try {
                    return JSON.stringify(JSON.parse(t), null, 2);
                  } catch {
                    return cellPreview.value;
                  }
                }
                return cellPreview.value;
              })()}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
