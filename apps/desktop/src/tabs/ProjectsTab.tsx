import { FolderOpen, Trash2 } from "lucide-react";
import { MESSAGES, type Locale } from "../i18n";
import type { ProjectRecord } from "../types";

export function ProjectsTab({
  locale,
  projects,
  projectPath,
  projectName,
  onProjectPathChange,
  onProjectNameChange,
  onInitProject,
  onPickProjectDir,
  onProjectUp,
  onProjectDown,
  onRemoveProject,
}: {
  locale: Locale;
  projects: ProjectRecord[];
  projectPath: string;
  projectName: string;
  onProjectPathChange: (val: string) => void;
  onProjectNameChange: (val: string) => void;
  onInitProject: (e: React.FormEvent) => void;
  onPickProjectDir: () => void;
  onProjectUp: (p: ProjectRecord) => void;
  onProjectDown: (p: ProjectRecord) => void;
  onRemoveProject: (p: ProjectRecord) => void;
}) {
  const t = MESSAGES[locale];
  return (
    <div className="space-y-6">
      <form
        onSubmit={onInitProject}
        className="flex flex-col gap-3 rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4 sm:flex-row"
      >
        <div className="flex flex-1 gap-2">
          <input
            value={projectPath}
            onChange={(e) => onProjectPathChange(e.target.value)}
            placeholder={t.projects.pathPlaceholder}
            className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 outline-none focus:border-orange-500/50"
          />
          <button
            type="button"
            onClick={onPickProjectDir}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            {t.projects.browseBtn}
          </button>
        </div>
        <input
          value={projectName}
          onChange={(e) => onProjectNameChange(e.target.value)}
          placeholder={t.projects.namePlaceholder}
          className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 outline-none focus:border-orange-500/50 sm:w-48"
        />
        <button
          type="submit"
          className="rounded-lg bg-orange-500 px-4 py-2 text-xs font-medium text-zinc-950 hover:bg-orange-400"
        >
          {t.projects.initButton}
        </button>
      </form>

      <div className="divide-y divide-zinc-800/60 rounded-xl border border-zinc-800/80 bg-zinc-900/40">
        {projects.length === 0 ? (
          <div className="p-6 text-center text-xs text-zinc-500">
            {t.projects.emptyProjects}{" "}
            <code className="text-zinc-300">oxenv project init</code>.
          </div>
        ) : (
          projects.map((p) => (
            <div
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div>
                <div className="text-sm font-medium">{p.name}</div>
                <div className="font-mono text-xs text-zinc-500">{p.path}</div>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-right">
                  <div className="font-mono text-xs text-orange-300">
                    {p.domain ?? "-"}
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    TLS: {p.tls ? t.projects.tlsOn : t.projects.tlsOff}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => onProjectUp(p)}
                    className="rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-100 hover:bg-zinc-700"
                  >
                    {t.projects.up}
                  </button>
                  <button
                    onClick={() => onProjectDown(p)}
                    className="rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-100 hover:bg-zinc-700"
                  >
                    {t.projects.down}
                  </button>
                  <button
                    onClick={() => onRemoveProject(p)}
                    title={t.projects.unregisterTitle}
                    className="rounded-md border border-zinc-800 p-1.5 text-zinc-400 hover:border-red-500/40 hover:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
