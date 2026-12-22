import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Terminal,
  Trash2,
} from "lucide-react";
import { Select } from "./Select";
import { api } from "../lib/api";
import type {
  RedisConnection,
  RedisKeyDetail,
  RedisKeySummary,
  RedisServerInfo,
} from "../types";
import type { Locale } from "../i18n";

const QUICK_PATTERNS = ["*", "user:*", "session:*", "cache:*"];

function tryPrettyJson(raw: string): { text: string; isJson: boolean } {
  const t = raw.trim();
  if (!(t.startsWith("{") || t.startsWith("["))) return { text: raw, isJson: false };
  try {
    return { text: JSON.stringify(JSON.parse(t), null, 2), isJson: true };
  } catch {
    return { text: raw, isJson: false };
  }
}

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
  const [db, setDb] = useState<string>("0");

  const [info, setInfo] = useState<RedisServerInfo | null>(null);
  const [pattern, setPattern] = useState<string>("*");
  const [keys, setKeys] = useState<RedisKeySummary[]>([]);
  const [selected, setSelected] = useState<RedisKeyDetail | null>(null);
  const [editValue, setEditValue] = useState<string>("");
  const [editTtl, setEditTtl] = useState<string>("");
  const [prettyJson, setPrettyJson] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);

  const [newKey, setNewKey] = useState<string>("");
  const [newVal, setNewVal] = useState<string>("");
  const [newTtl, setNewTtl] = useState<string>("");
  const [showAdd, setShowAdd] = useState<boolean>(false);

  const [cmdInput, setCmdInput] = useState<string>("PING");
  const [cmdOutput, setCmdOutput] = useState<string>("");

  const zh = locale === "zh";

  const makeConn = (overrideDb?: string, markAutoConnect?: boolean): RedisConnection => {
    const parsedPort = Number(port) || defaultPort;
    const targetDb = Number(overrideDb ?? db) || 0;
    try {
      const prev = JSON.parse(localStorage.getItem(storageKey) || "{}");
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          host: host.trim(),
          port: parsedPort,
          rememberPassword,
          password: rememberPassword ? password : "",
          autoConnect: rememberPassword
            ? (markAutoConnect ?? prev.autoConnect ?? false)
            : false,
        })
      );
    } catch {
      // ignore
    }
    return {
      host: host.trim() || "127.0.0.1",
      port: parsedPort,
      password,
      db: targetDb,
    };
  };

  useEffect(() => {
    if (!confirmDel) return;
    const timer = window.setTimeout(() => setConfirmDel(null), 3000);
    return () => window.clearTimeout(timer);
  }, [confirmDel]);

  // Silently reconnect on mount if previously connected with Remember Password.
  useEffect(() => {
    let cancelled = false;
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
      if (!saved.autoConnect || !saved.rememberPassword) return;
      const conn: RedisConnection = {
        host: saved.host || "127.0.0.1",
        port: Number(saved.port) || defaultPort,
        password: saved.password || "",
        db: 0,
      };
      setLoading(true);
      Promise.all([api.redisInfo(conn), api.redisScan(conn, "*", 100)])
        .then(([srv, list]) => {
          if (cancelled) return;
          setInfo(srv);
          setKeys(list);
        })
        .catch(() => {
          // Stay quietly on the connection card if Redis isn't running.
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
  }, []);

  const handleConnectAndScan = async (
    nextPattern = pattern,
    overrideDb?: string
  ) => {
    setLoading(true);
    onError(null);
    try {
      const conn = makeConn(overrideDb, true);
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

  const handleDbChange = (nextDb: string) => {
    setDb(nextDb);
    setSelected(null);
    if (info) {
      void handleConnectAndScan(pattern, nextDb);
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
    if (!selected || selected.key_type !== "string" || saving) return;
    setSaving(true);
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
    } finally {
      setSaving(false);
    }
  };

  const handleCopyValue = async () => {
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(
        selected.key_type === "string"
          ? editValue
          : JSON.stringify(selected.value, null, 2)
      );
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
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
      setShowAdd(false);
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

  const prettyInfo =
    selected?.key_type === "string"
      ? tryPrettyJson(editValue)
      : { text: editValue, isJson: false };

  return (
    <div
      className={
        info
          ? "flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden"
          : "max-w-2xl space-y-4"
      }
    >
      {/* Connection Bar */}
      <section className="oxenv-card shrink-0 space-y-3 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[13px] font-semibold text-zinc-100">
            {zh ? "Redis 数据浏览" : "Redis Data Browser"}
          </div>
          {info && (
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-zinc-400">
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
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleConnectAndScan();
            }}
            placeholder={zh ? "密码（可选）" : "Password (optional)"}
            className="oxenv-input font-mono sm:col-span-3"
          />
          <div className="sm:col-span-2">
            <Select<string>
              value={db}
              onChange={handleDbChange}
              className="w-full"
              options={Array.from({ length: 16 }, (_, i) => ({
                value: String(i),
                label: `DB ${i}`,
              }))}
            />
          </div>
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
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-zinc-400">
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
      </section>

      {info && (
        <>
          {/* Two-Column Key Explorer */}
          <section className="oxenv-card grid min-h-0 flex-1 grid-cols-1 overflow-hidden md:grid-cols-12">
            {/* Key List */}
            <div className="flex flex-col border-b border-[var(--ox-divider)] md:col-span-5 md:border-b-0 md:border-r">
              <div className="space-y-2 border-b border-[var(--ox-divider)] p-2.5">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleConnectAndScan(pattern);
                  }}
                  className="flex items-center gap-1.5"
                >
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-zinc-500" />
                    <input
                      value={pattern}
                      onChange={(e) => setPattern(e.target.value)}
                      placeholder="user:*"
                      className="oxenv-input h-7 w-full pl-7 font-mono"
                    />
                  </div>
                  <button type="submit" className="oxenv-btn-quiet px-2.5">
                    SCAN
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAdd((v) => !v)}
                    className="oxenv-btn-quiet px-2"
                    title={zh ? "新增 Key" : "Add Key"}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </form>
                <div className="flex flex-wrap gap-1">
                  {QUICK_PATTERNS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => {
                        setPattern(p);
                        void handleConnectAndScan(p);
                      }}
                      className={`cursor-pointer rounded border px-1.5 py-0.5 font-mono text-[10px] transition-colors ${
                        pattern === p
                          ? "border-[var(--ox-input-border)] bg-zinc-800 text-zinc-100"
                          : "border-transparent text-zinc-500 hover:bg-[var(--ox-hover)] hover:text-zinc-200"
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              {showAdd && (
                <form
                  onSubmit={(e) => void handleCreateKey(e)}
                  className="space-y-1.5 border-b border-[var(--ox-divider)] bg-zinc-950/50 p-2.5"
                >
                  <input
                    value={newKey}
                    onChange={(e) => setNewKey(e.target.value)}
                    placeholder={zh ? "Key 名称" : "Key name"}
                    className="oxenv-input h-7 w-full font-mono"
                  />
                  <div className="flex gap-1.5">
                    <input
                      value={newVal}
                      onChange={(e) => setNewVal(e.target.value)}
                      placeholder={zh ? "String 值" : "String value"}
                      className="oxenv-input h-7 flex-1 font-mono"
                    />
                    <input
                      value={newTtl}
                      onChange={(e) => setNewTtl(e.target.value)}
                      placeholder="TTL"
                      className="oxenv-input h-7 w-16 font-mono"
                    />
                    <button type="submit" className="oxenv-btn-quiet px-2.5">
                      {zh ? "创建" : "Add"}
                    </button>
                  </div>
                </form>
              )}

              <div className="oxenv-scroll min-h-0 flex-1 overflow-y-auto p-1.5">
                {keys.length === 0 ? (
                  <div className="p-8 text-center text-xs text-zinc-500">
                    {zh ? "未扫描到匹配的 Key" : "No keys matched"}
                  </div>
                ) : (
                  keys.map((k) => (
                    <button
                      key={k.key}
                      type="button"
                      onClick={() => void handleSelectKey(k.key)}
                      className={`flex h-7 w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 text-left text-xs transition-colors hover:bg-[var(--ox-hover)] ${
                        selected?.key === k.key
                          ? "bg-[var(--ox-hover)] font-medium text-zinc-100"
                          : "text-zinc-400"
                      }`}
                    >
                      <span className="truncate font-mono">{k.key}</span>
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

            {/* Structured Value Viewer / Editor */}
            <div className="flex min-w-0 flex-col p-4 md:col-span-7">
              {!selected ? (
                <div className="flex flex-1 items-center justify-center text-xs text-zinc-500">
                  {zh ? "点击左侧 Key 查看或编辑内容" : "Select a key to inspect"}
                </div>
              ) : (
                <div className="flex min-h-0 flex-1 flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-mono text-xs font-semibold text-zinc-100">
                        {selected.key}
                      </div>
                      <div className="mt-0.5 text-[11px] text-zinc-500">
                        {selected.key_type.toUpperCase()} · TTL:{" "}
                        {selected.ttl === -1
                          ? zh ? "永久" : "never"
                          : `${selected.ttl}s`}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {prettyInfo.isJson && (
                        <button
                          type="button"
                          onClick={() => setPrettyJson((v) => !v)}
                          className="oxenv-btn-quiet h-7 px-2 text-[11px]"
                        >
                          {prettyJson ? "Raw" : "JSON"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleSelectKey(selected.key)}
                        className="oxenv-btn-quiet h-7 px-2"
                        title={zh ? "重新读取" : "Reload"}
                      >
                        <RefreshCw className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyValue()}
                        className="oxenv-btn-quiet h-7 px-2"
                        title={zh ? "复制值" : "Copy value"}
                      >
                        {copied ? <Check className="h-3 w-3 text-[var(--ox-running)]" /> : <Copy className="h-3 w-3" />}
                      </button>
                      {selected.key_type === "string" && (
                        <>
                          <input
                            value={editTtl}
                            onChange={(e) => setEditTtl(e.target.value)}
                            placeholder="TTL(s)"
                            className="oxenv-input h-7 w-16 font-mono"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSaveString()}
                            disabled={saving}
                            className="oxenv-btn-quiet h-7 gap-1 px-2.5"
                          >
                            <Save className="h-3 w-3" />
                            {saving ? (zh ? "保存中" : "Saving") : zh ? "保存" : "Save"}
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
                            {zh ? "确认" : "OK"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDel(null)}
                            className="h-7 rounded border border-[var(--ox-input-border)] px-2 text-[11px] text-zinc-400"
                          >
                            {zh ? "取消" : "No"}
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

                  {/* Structured views by Redis type */}
                  {selected.key_type === "hash" &&
                  selected.value &&
                  typeof selected.value === "object" ? (
                    <div className="oxenv-scroll max-h-80 flex-1 overflow-auto rounded-lg border border-[var(--ox-surface-border)] bg-zinc-950/35">
                      <table className="w-full text-left font-mono text-[11px]">
                        <thead className="sticky top-0 border-b border-[var(--ox-divider)] bg-[var(--ox-surface)] text-zinc-400">
                          <tr>
                            <th className="px-3 py-2 font-semibold">Field</th>
                            <th className="px-3 py-2 font-semibold">Value</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--ox-divider)] text-zinc-200">
                          {Object.entries(
                            selected.value as Record<string, unknown>
                          ).map(([f, v]) => (
                            <tr key={f} className="hover:bg-[var(--ox-hover)]">
                              <td className="whitespace-nowrap px-3 py-1.5 font-medium text-zinc-300">
                                {f}
                              </td>
                              <td className="break-all px-3 py-1.5">
                                {String(v ?? "")}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : selected.key_type === "zset" &&
                    Array.isArray(selected.value) ? (
                    <div className="oxenv-scroll max-h-80 flex-1 overflow-auto rounded-lg border border-[var(--ox-surface-border)] bg-zinc-950/35">
                      <table className="w-full text-left font-mono text-[11px]">
                        <thead className="sticky top-0 border-b border-[var(--ox-divider)] bg-[var(--ox-surface)] text-zinc-400">
                          <tr>
                            <th className="px-3 py-2 font-semibold">Member</th>
                            <th className="px-3 py-2 text-right font-semibold">
                              Score
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--ox-divider)] text-zinc-200">
                          {(
                            selected.value as {
                              member: string;
                              score: string;
                            }[]
                          ).map((item, i) => (
                            <tr key={i} className="hover:bg-[var(--ox-hover)]">
                              <td className="break-all px-3 py-1.5">
                                {item.member}
                              </td>
                              <td className="px-3 py-1.5 text-right tabular-nums text-zinc-400">
                                {item.score}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (selected.key_type === "list" ||
                      selected.key_type === "set") &&
                    Array.isArray(selected.value) ? (
                    <div className="oxenv-scroll max-h-80 flex-1 overflow-auto rounded-lg border border-[var(--ox-surface-border)] bg-zinc-950/35">
                      <table className="w-full text-left font-mono text-[11px]">
                        <thead className="sticky top-0 border-b border-[var(--ox-divider)] bg-[var(--ox-surface)] text-zinc-400">
                          <tr>
                            <th className="w-12 px-3 py-2 text-right font-normal">
                              #
                            </th>
                            <th className="px-3 py-2 font-semibold">Value</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--ox-divider)] text-zinc-200">
                          {(selected.value as unknown[]).map((item, i) => (
                            <tr key={i} className="hover:bg-[var(--ox-hover)]">
                              <td className="px-3 py-1.5 text-right tabular-nums text-zinc-500">
                                {i}
                              </td>
                              <td className="break-all px-3 py-1.5">
                                {String(item ?? "")}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <textarea
                      value={
                        selected.key_type === "string" && prettyJson && prettyInfo.isJson
                          ? prettyInfo.text
                          : editValue
                      }
                      readOnly={selected.key_type !== "string" || (prettyJson && prettyInfo.isJson)}
                      onChange={(e) => setEditValue(e.target.value)}
                      rows={10}
                      className="oxenv-scroll flex-1 rounded-lg border border-[var(--ox-input-border)] bg-[var(--ox-input-bg)] p-3 font-mono text-xs leading-relaxed text-zinc-100 outline-none focus:border-[var(--ox-active-bar)]"
                    />
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Compact Command Console */}
          <section className="oxenv-card space-y-2.5 p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-300">
              <Terminal className="h-3.5 w-3.5 text-zinc-400" />
              {zh ? "命令控制台" : "Command Console"}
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
