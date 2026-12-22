import { useEffect, useRef, useState } from "react";
import { FolderOpen, RotateCcw, RotateCw, Save } from "lucide-react";
import { MESSAGES, type Locale } from "../i18n";
import { api } from "../lib/api";

export function ConfigEditor({
  serviceId,
  serviceName,
  locale,
  onNotice,
  onError,
  onOpenConfigDir,
}: {
  serviceId: string;
  serviceName: string;
  locale: Locale;
  onNotice: (msg: string | null) => void;
  onError: (msg: string | null) => void;
  onOpenConfigDir: (svcId: string) => void;
}) {
  const t = MESSAGES[locale].workspace;
  const [supported, setSupported] = useState(true);
  const [path, setPath] = useState<string | null>(null);
  const [savedContent, setSavedContent] = useState("");
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const gutterRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const dirty = draft !== savedContent;
  const lineCount = Math.max(1, draft.split("\n").length);

  const loadConfig = async () => {
    setLoading(true);
    onError(null);
    try {
      const cfg = await api.readServiceConfig(serviceId);
      setSupported(cfg.supported);
      setPath(cfg.path);
      setSavedContent(cfg.content);
      setDraft(cfg.content);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadConfig();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serviceId]);

  const handleSave = async () => {
    setSaving(true);
    onError(null);
    onNotice(null);
    try {
      const cfg = await api.saveServiceConfig(serviceId, draft);
      setSavedContent(cfg.content);
      setDraft(cfg.content);
      onNotice(t.configSavedNotice(serviceName));
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    onError(null);
    onNotice(null);
    try {
      const cfg = await api.resetServiceConfig(serviceId);
      setSavedContent(cfg.content);
      setDraft(cfg.content);
      onNotice(t.configResetNotice(serviceName));
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  if (!supported && !loading) {
    return (
      <div className="oxenv-card p-8 text-center text-xs text-zinc-400">
        {t.configUnsupported(serviceName)}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span
          className="truncate font-mono text-zinc-400"
          title={path ?? undefined}
        >
          {path ?? "..."}
        </span>
        {dirty && (
          <span className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-300">
            {t.configUnsaved}
          </span>
        )}
      </div>

      <div className="flex h-[420px] overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 font-mono text-xs">
        <div
          ref={gutterRef}
          className="select-none overflow-hidden border-r border-zinc-800/80 bg-zinc-900/40 px-3 py-3 text-right leading-5 text-zinc-600"
          aria-hidden="true"
        >
          {Array.from({ length: lineCount }, (_, idx) => (
            <div key={idx}>{idx + 1}</div>
          ))}
        </div>
        <textarea
          ref={textareaRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onScroll={(e) => {
            if (gutterRef.current) {
              gutterRef.current.scrollTop = e.currentTarget.scrollTop;
            }
          }}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
              e.preventDefault();
              if (supported && !saving) void handleSave();
            } else if (e.key === "Tab") {
              e.preventDefault();
              const el = e.currentTarget;
              const start = el.selectionStart;
              const end = el.selectionEnd;
              const next =
                draft.slice(0, start) + "  " + draft.slice(end);
              setDraft(next);
              window.requestAnimationFrame(() => {
                el.selectionStart = el.selectionEnd = start + 2;
              });
            }
          }}
          spellCheck={false}
          disabled={loading}
          className="oxenv-scroll flex-1 resize-none overflow-auto bg-transparent p-3 leading-5 text-zinc-200 outline-none"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={!dirty || saving || loading}
          className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3.5 py-1.5 text-xs font-medium text-zinc-950 hover:bg-orange-400 disabled:opacity-40"
        >
          <Save className="h-3.5 w-3.5" />
          {t.configSave}
        </button>
        <button
          type="button"
          onClick={() => void loadConfig()}
          disabled={loading || saving}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ox-input-border)] bg-[var(--ox-surface)] px-3 py-1.5 text-xs text-zinc-200 hover:bg-[var(--ox-hover)] disabled:opacity-50"
        >
          <RotateCw className="h-3.5 w-3.5" />
          {t.configReload}
        </button>
        <button
          type="button"
          onClick={() => void handleReset()}
          disabled={saving || loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ox-input-border)] bg-[var(--ox-surface)] px-3 py-1.5 text-xs text-zinc-200 hover:bg-[var(--ox-hover)] disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          {t.configReset}
        </button>
        <button
          type="button"
          onClick={() => onOpenConfigDir(serviceId)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-300 hover:border-zinc-700 hover:text-zinc-100"
        >
          <FolderOpen className="h-3.5 w-3.5" />
          {t.configOpenDir}
        </button>
      </div>
    </div>
  );
}
