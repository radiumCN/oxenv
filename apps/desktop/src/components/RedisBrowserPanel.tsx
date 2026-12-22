import { useState } from "react";
import {
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Terminal,
  Trash2,
} from "lucide-react";
import { api } from "../lib/api";
import type {
  RedisConnection,
  RedisKeyDetail,
  RedisKeySummary,
  RedisServerInfo,
} from "../types";
import type { Locale } from "../i18n";

export function RedisBrowserPanel({
  defaultPort = 6379,
  locale,
  onNotice,
  onError,
}: {
  defaultPort?: number;
  locale: Locale;
  onNotice: (msg: string | null) => void;
  onError: (msg: string | null) => void;
}) {
  const storageKey = "oxenv.redis_conn";
  const [host, setHost] = useState<string>(() => {
    try {
      return JSON.parse(localStorage.getItem(storageKey) || "{}").host || "127.0.0.1";
    } catch {
      return "127.0.0.1";
    }
  });
  const [port, setPort] = useState<string>(() => {
    try {
      return String(
        JSON.parse(localStorage.getItem(storageKey) || "{}").port || defaultPort
      );
    } catch {
      return String(defaultPort);
    }
  });
  const [password, setPassword] = useState<string>("");
  const [db, setDb] = useState<number>(0);

  const [info, setInfo] = useState<RedisServerInfo | null>(null);
  const [pattern, setPattern] = useState<string>("*");
  const [keys, setKeys] = useState<RedisKeySummary[]>([]);
  const [selected, setSelected] = useState<RedisKeyDetail | null>(null);
  const [editValue, setEditValue] = useState<string>("");
  const [editTtl, setEditTtl] = useState<string>("");
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  const [newKey, setNewKey] = useState<string>("");
  const [newVal, setNewVal] = useState<string>("");
  const [newTtl, setNewTtl] = useState<string>("");

  const [cmdInput, setCmdInput] = useState<string>("PING");
  const [cmdOutput, setCmdOutput] = useState<string>("");

  const zh = locale === "zh";

  const makeConn = (): RedisConnection => {
    const parsedPort = Number(port) || defaultPort;
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({ host: host.trim(), port: parsedPort })
      );
    } catch {
      // ignore
    }
    return {
      host: host.trim() || "127.0.0.1",
      port: parsedPort,
      password,
      db,
    };
  };

  const handleConnectAndScan = async (nextPattern = pattern) => {
    setLoading(true);
    onError(null);
    try {
      const conn = makeConn();
      const [srv, list] = await Promise.all([
        api.redisInfo(conn),
        api.redisScan(conn, nextPattern, 100),
      ]);
      setInfo(srv);
      setKeys(list);
    } catch (err) {
      setInfo(null);
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleSelectKey = async (key: string) => {
    onError(null);
    try {
      const detail = await api.redisGet(makeConn(), key);
      setSelected(detail);
      setEditValue(
        detail.key_type === "string"
          ? String(detail.value ?? "")
          : JSON.stringify(detail.value, null, 2)
      );
      setEditTtl(detail.ttl > 0 ? String(detail.ttl) : "");
      setConfirmDel(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSaveString = async () => {
    if (!selected || selected.key_type !== "string") return;
    onError(null);
    onNotice(null);
    try {
      const ttlNum = editTtl.trim() ? Number(editTtl.trim()) : null;
      await api.redisSet(
        makeConn(),
        selected.key,
        editValue,
        ttlNum && ttlNum > 0 ? ttlNum : null
      );
      onNotice(zh ? `已保存 Key：${selected.key}` : `Saved key: ${selected.key}`);
      await handleSelectKey(selected.key);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteKey = async (key: string) => {
    onError(null);
    onNotice(null);
    try {
      await api.redisDel(makeConn(), key);
      setConfirmDel(null);
      if (selected?.key === key) setSelected(null);
      onNotice(zh ? `已删除 Key：${key}` : `Deleted key: ${key}`);
      await handleConnectAndScan();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKey.trim()) return;
    onError(null);
    onNotice(null);
    try {
      const ttlNum = newTtl.trim() ? Number(newTtl.trim()) : null;
      await api.redisSet(
        makeConn(),
        newKey.trim(),
        newVal,
        ttlNum && ttlNum > 0 ? ttlNum : null
      );
      const created = newKey.trim();
      setNewKey("");
      setNewVal("");
      setNewTtl("");
      onNotice(zh ? `已新增 Key：${created}` : `Created key: ${created}`);
      await handleConnectAndScan();
      await handleSelectKey(created);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleExecCmd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cmdInput.trim()) return;
    onError(null);
    try {
      const out = await api.redisExec(makeConn(), cmdInput);
      setCmdOutput(out);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="max-w-5xl space-y-4">
      {/* Connection Bar */}
      <section className="oxenv-card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[13px] font-semibold text-zinc-100">
            {zh ? "Redis 直连浏览" : "Redis Data Browser"}
          </div>
          {info && (
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-zinc-400">
              <span className="oxenv-badge-running inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-sans font-medium">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--ox-running)]" />
                {info.version ? `v${info.version}` : "OK"}
              </span>
              {info.used_memory_human && <span>{info.used_memory_human}</span>}
              <span>· {info.db_size} keys</span>
            </div>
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
            placeholder="6379"
            className="oxenv-input font-mono sm:col-span-2"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={zh ? "密码（可选）" : "Password (optional)"}
            className="oxenv-input font-mono sm:col-span-3"
          />
          <select
            value={db}
            onChange={(e) => setDb(Number(e.target.value))}
            className="oxenv-input font-mono sm:col-span-2"
          >
            {Array.from({ length: 16 }, (_, i) => (
              <option key={i} value={i}>
                DB {i}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void handleConnectAndScan()}
            disabled={loading}
            className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-orange-500 px-3 text-xs font-medium text-zinc-950 transition-colors disabled:opacity-50 sm:col-span-2"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
            {info ? (zh ? "刷新" : "Refresh") : zh ? "连接" : "Connect"}
          </button>
        </div>
      </section>

      {info && (
        <>
          {/* Two-Column Key Explorer */}
          <section className="oxenv-card grid min-h-[340px] grid-cols-1 overflow-hidden md:grid-cols-12">
            {/* Key List */}
            <div className="flex flex-col border-b border-[var(--ox-divider)] md:col-span-5 md:border-b-0 md:border-r">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleConnectAndScan(pattern);
                }}
                className="flex items-center gap-1.5 border-b border-[var(--ox-divider)] p-2.5"
              >
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-zinc-500" />
                  <input
                    value={pattern}
                    onChange={(e) => setPattern(e.target.value)}
                    placeholder="SCAN pattern (e.g. user:*)"
                    className="oxenv-input h-7 w-full pl-7 font-mono"
                  />
                </div>
                <button type="submit" className="oxenv-btn-quiet">
                  SCAN
                </button>
              </form>
              <div className="oxenv-scroll max-h-80 flex-1 divide-y divide-[var(--ox-divider)] overflow-y-auto">
                {keys.length === 0 ? (
                  <div className="p-6 text-center text-xs text-zinc-500">
                    {zh ? "未扫描到匹配的 Key" : "No keys matched"}
                  </div>
                ) : (
                  keys.map((k) => (
                    <button
                      key={k.key}
                      type="button"
                      onClick={() => void handleSelectKey(k.key)}
                      className={`flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-[var(--ox-hover)] ${
                        selected?.key === k.key ? "bg-[var(--ox-hover)] font-medium" : ""
                      }`}
                    >
                      <span className="truncate font-mono text-zinc-100">
                        {k.key}
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        <span className="rounded border border-[var(--ox-surface-border)] px-1 py-0.5 font-mono text-[9px] uppercase text-zinc-500">
                          {k.key_type}
                        </span>
                        {k.ttl > 0 && (
                          <span className="font-mono text-[10px] text-zinc-500">
                            {k.ttl}s
                          </span>
                        )}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* Key Value Viewer / Editor */}
            <div className="flex flex-col p-4 md:col-span-7">
              {!selected ? (
                <div className="flex flex-1 items-center justify-center text-xs text-zinc-500">
                  {zh ? "点击左侧 Key 查看或编辑内容" : "Select a key to inspect"}
                </div>
              ) : (
                <div className="flex flex-1 flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-mono text-xs font-semibold text-zinc-100">
                        {selected.key}
                      </div>
                      <div className="mt-0.5 text-[11px] text-zinc-500">
                        {selected.key_type.toUpperCase()} · TTL:{" "}
                        {selected.ttl === -1
                          ? zh
                            ? "永久"
                            : "never"
                          : `${selected.ttl}s`}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {selected.key_type === "string" && (
                        <>
                          <input
                            value={editTtl}
                            onChange={(e) => setEditTtl(e.target.value)}
                            placeholder="TTL(s)"
                            className="oxenv-input h-7 w-20 font-mono"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSaveString()}
                            className="oxenv-btn-quiet gap-1"
                          >
                            <Save className="h-3 w-3" />
                            {zh ? "保存" : "Save"}
                          </button>
                        </>
                      )}
                      {confirmDel === selected.key ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDeleteKey(selected.key)}
                            className="h-7 rounded bg-red-600 px-2 text-[11px] font-medium text-white"
                          >
                            {zh ? "确认" : "Confirm"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDel(null)}
                            className="h-7 rounded border border-[var(--ox-input-border)] px-2 text-[11px] text-zinc-400"
                          >
                            {zh ? "取消" : "Cancel"}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDel(selected.key)}
                          className="inline-flex h-7 items-center gap-1 rounded border border-[var(--ox-surface-border)] px-2 text-xs text-zinc-400 hover:border-red-500/30 hover:text-red-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <textarea
                    value={editValue}
                    readOnly={selected.key_type !== "string"}
                    onChange={(e) => setEditValue(e.target.value)}
                    rows={10}
                    className="oxenv-scroll flex-1 rounded-lg border border-[var(--ox-input-border)] bg-[var(--ox-input-bg)] p-3 font-mono text-xs text-zinc-100 outline-none focus:border-[var(--ox-active-bar)]"
                  />
                </div>
              )}
            </div>
          </section>

          {/* Add String Key */}
          <form
            onSubmit={(e) => void handleCreateKey(e)}
            className="oxenv-card flex flex-wrap items-center gap-2 p-3.5"
          >
            <input
              value={newKey}
              onChange={(e) => setNewKey(e.target.value)}
              placeholder={zh ? "新 Key 名称" : "New key"}
              className="oxenv-input w-48 font-mono"
            />
            <input
              value={newVal}
              onChange={(e) => setNewVal(e.target.value)}
              placeholder={zh ? "值 (String)" : "Value"}
              className="oxenv-input min-w-[180px] flex-1 font-mono"
            />
            <input
              value={newTtl}
              onChange={(e) => setNewTtl(e.target.value)}
              placeholder="TTL(s)"
              className="oxenv-input w-24 font-mono"
            />
            <button type="submit" className="oxenv-btn-quiet gap-1">
              <Plus className="h-3 w-3" />
              {zh ? "新增 Key" : "Add Key"}
            </button>
          </form>

          {/* Raw Redis CLI */}
          <section className="oxenv-card space-y-2.5 p-4">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-zinc-100">
              <Terminal className="h-3.5 w-3.5 text-zinc-400" />
              {zh ? "命令执行" : "Command Console"}
            </div>
            <form
              onSubmit={(e) => void handleExecCmd(e)}
              className="flex items-center gap-2"
            >
              <input
                value={cmdInput}
                onChange={(e) => setCmdInput(e.target.value)}
                placeholder="INFO server / DBSIZE / GET key"
                className="oxenv-input flex-1 font-mono"
              />
              <button type="submit" className="oxenv-btn-quiet gap-1">
                <Play className="h-3 w-3" />
                {zh ? "执行" : "Run"}
              </button>
            </form>
            {cmdOutput && (
              <pre className="oxenv-scroll max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-[var(--ox-surface-border)] bg-zinc-950/60 p-3 font-mono text-[11px] text-zinc-300">
                {cmdOutput}
              </pre>
            )}
          </section>
        </>
      )}
    </div>
  );
}
