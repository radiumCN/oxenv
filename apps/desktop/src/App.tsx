import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Activity,
  Box,
  Copy,
  ExternalLink,
  FolderKanban,
  FolderOpen,
  Gauge,
  Globe,
  Layers,
  Minus,
  Network,
  Play,
  RefreshCw,
  RotateCw,
  ScrollText,
  Settings,
  ShieldCheck,
  Square,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import { ServiceIcon } from "./components/ServiceIcon";
import {
  loadInitialLocale,
  MESSAGES,
  SERVICE_DESCRIPTIONS_ZH,
  type Locale,
} from "./i18n";
import { api } from "./lib/api";
import type {
  AvailableRelease,
  DetectedService,
  HostSummary,
  InstalledVersion,
  InstallProgress,
  OxEnvSettings,
  PortStatus,
  ProcessOrigin,
  ProjectRecord,
  ProxyEngine,
  ProxySyncResult,
  ResolvedEnv,
  ServiceCategory,
  ServiceStatus,
  SiteRecord,
  UpdateInfo,
  UserEnvSnapshot,
} from "./types";

type Tab =
  | "overview"
  | "services"
  | "versions"
  | "sites"
  | "projects"
  | "ports"
  | "logs"
  | "settings";

function StatusBadge({
  status,
  locale,
}: {
  status: ServiceStatus;
  locale: Locale;
}) {
  const styles: Record<ServiceStatus, string> = {
    running: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    stopped: "bg-zinc-800 text-zinc-300 border-zinc-700",
    installed: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    not_installed: "bg-zinc-900 text-zinc-500 border-zinc-800",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${styles[status]}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          status === "running"
            ? "bg-emerald-400"
            : status === "installed"
              ? "bg-sky-400"
              : "bg-zinc-500"
        }`}
      />
      {MESSAGES[locale].status[status]}
    </span>
  );
}

function OriginBadge({
  origin,
  locale,
}: {
  origin: ProcessOrigin;
  locale: Locale;
}) {
  if (origin === "none") return null;
  const cls =
    origin === "managed"
      ? "border-orange-500/30 bg-orange-500/10 text-orange-300"
      : "border-zinc-700 bg-zinc-800/80 text-zinc-300";
  return (
    <span
      className={`rounded border px-1.5 py-0.5 text-[10px] uppercase tracking-wider ${cls}`}
    >
      {MESSAGES[locale].origin[origin]}
    </span>
  );
}

export default function App() {
  const [tab, setTab] = useState<Tab>("overview");
  const [locale, setLocale] = useState<Locale>(loadInitialLocale);
  const [category, setCategory] = useState<ServiceCategory | "all">("all");
  const [showMissing, setShowMissing] = useState<boolean>(false);
  const [serviceQuery, setServiceQuery] = useState<string>("");
  const [backupJson, setBackupJson] = useState<string>("");
  const [summary, setSummary] = useState<HostSummary | null>(null);
  const [services, setServices] = useState<DetectedService[]>([]);
  const [versions, setVersions] = useState<InstalledVersion[]>([]);
  const [available, setAvailable] = useState<AvailableRelease[]>([]);
  const [availableLoading, setAvailableLoading] = useState<boolean>(false);
  const lastFetchedServiceRef = useRef<string | null>(null);
  const [supportedReleaseServices, setSupportedReleaseServices] = useState<
    string[]
  >([
    "node",
    "go",
    "java",
    "flutter",
    "bun",
    "deno",
    "caddy",
    "mailpit",
    "mkcert",
  ]);
  const [releaseService, setReleaseService] = useState<string>("node");
  const [ltsOnly, setLtsOnly] = useState<boolean>(true);
  const [liveLogs, setLiveLogs] = useState<boolean>(false);
  const [installProgress, setInstallProgress] =
    useState<InstallProgress | null>(null);
  const [settings, setSettings] = useState<OxEnvSettings | null>(null);
  const [manifestInput, setManifestInput] = useState<string>("");
  const [userEnv, setUserEnv] = useState<UserEnvSnapshot | null>(null);
  const [envKeyInput, setEnvKeyInput] = useState<string>("");
  const [envValInput, setEnvValInput] = useState<string>("");
  const [envPathInput, setEnvPathInput] = useState<string>("");
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState<boolean>(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [ports, setPorts] = useState<PortStatus[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [sites, setSites] = useState<SiteRecord[]>([]);
  const [siteDomain, setSiteDomain] = useState<string>("");
  const [siteUpstream, setSiteUpstream] = useState<string>(
    "http://127.0.0.1:3000"
  );
  const [siteEngine, setSiteEngine] = useState<ProxyEngine>("caddy");
  const [siteTls, setSiteTls] = useState<boolean>(true);
  const [syncResult, setSyncResult] = useState<ProxySyncResult | null>(null);
  const [proxyPreviewTab, setProxyPreviewTab] = useState<"caddy" | "nginx">(
    "caddy"
  );
  const [hostsPreview, setHostsPreview] = useState<string>("");
  const [confirmClearLogs, setConfirmClearLogs] = useState<boolean>(false);
  const [confirmUninstallServiceId, setConfirmUninstallServiceId] = useState<
    string | null
  >(null);
  const [confirmUninstallVersionKey, setConfirmUninstallVersionKey] = useState<
    string | null
  >(null);
  const [portQuery, setPortQuery] = useState<string>("");
  const [confirmKillPid, setConfirmKillPid] = useState<number | null>(null);
  const [currentEnv, setCurrentEnv] = useState<ResolvedEnv | null>(null);
  const [selectedLogSvc, setSelectedLogSvc] = useState<string>("caddy");
  const [logs, setLogs] = useState<string[]>([]);
  const [projectPath, setProjectPath] = useState<string>("");
  const [projectName, setProjectName] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [busyKeys, setBusyKeys] = useState<Record<string, boolean>>({});
  const [appVersion, setAppVersion] = useState<string>("0.1.0");
  const [isMaximized, setIsMaximized] = useState<boolean>(false);

  const isBusy = useCallback((key: string) => Boolean(busyKeys[key]), [busyKeys]);

  const runBusy = useCallback(
    async (key: string, fn: () => Promise<void>) => {
      setBusyKeys((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
      try {
        await fn();
      } finally {
        setBusyKeys((prev) => {
          if (!prev[key]) return prev;
          const next = { ...prev };
          delete next[key];
          return next;
        });
      }
    },
    []
  );

  const t = MESSAGES[locale];

  // Disable browser F-keys (F1-F12), reload/devtools shortcuts, and non-editable context menu.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (/^F([1-9]|1[0-2])$/.test(e.key)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (api.isDesktop() && (e.ctrlKey || e.metaKey)) {
        const lower = e.key.toLowerCase();
        if (
          lower === "r" ||
          lower === "p" ||
          lower === "f" ||
          (e.shiftKey && (lower === "i" || lower === "j" || lower === "r"))
        ) {
          e.preventDefault();
          e.stopPropagation();
        }
      }
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (!api.isDesktop()) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.closest("pre"))
      ) {
        return;
      }
      e.preventDefault();
    };

    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("contextmenu", handleContextMenu);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("contextmenu", handleContextMenu);
    };
  }, []);

  // Track maximized state for custom titlebar icon in desktop mode.
  useEffect(() => {
    if (!api.isDesktop()) return;
    getVersion()
      .then((v) => setAppVersion(v))
      .catch(() => {});
    const win = getCurrentWindow();
    let unlisten: (() => void) | undefined;
    win
      .isMaximized()
      .then(setIsMaximized)
      .catch(() => {});
    win
      .onResized(() => {
        win
          .isMaximized()
          .then(setIsMaximized)
          .catch(() => {});
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    window.localStorage.setItem("oxenv.locale", locale);
    document.documentElement.lang = locale === "zh" ? "zh-CN" : "en";
    void api.setTrayLocale(locale).catch(() => {});
  }, [locale]);

  const serviceDesc = useCallback(
    (svc: DetectedService) =>
      locale === "zh"
        ? (SERVICE_DESCRIPTIONS_ZH[svc.id] ?? svc.description)
        : svc.description,
    [locale]
  );

  const refreshAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const snap = await api.getBootstrapSnapshot();
      setSummary(snap.summary);
      setServices(snap.services);
      setVersions(snap.versions);
      setPorts(snap.ports);
      setProjects(snap.projects);
      setCurrentEnv(snap.current_env);
      setSites(snap.sites);
      setSettings(snap.settings);
      setManifestInput(snap.settings.manifest_url ?? "");
      setUserEnv(snap.user_env);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    api
      .onInstallProgress((progress) => {
        setInstallProgress(progress.phase === "done" ? null : progress);
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    setError(null);
    setNotice(null);
    setConfirmUninstallServiceId(null);
    setConfirmUninstallVersionKey(null);
  }, [tab]);

  useEffect(() => {
    if (tab !== "versions") return;
    let active = true;
    api
      .listSupportedReleaseServices()
      .then((list) => {
        if (active && list.length > 0) {
          setSupportedReleaseServices(list);
          if (!list.includes(releaseService)) {
            setReleaseService(list[0]);
          }
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [tab]);

  useEffect(() => {
    if (tab !== "versions") return;
    let active = true;
    const switchedService = lastFetchedServiceRef.current !== releaseService;
    lastFetchedServiceRef.current = releaseService;
    setError(null);
    if (switchedService) {
      setAvailable([]);
    }
    setAvailableLoading(true);
    api
      .listAvailableVersions(
        releaseService,
        releaseService === "node" && ltsOnly,
        12
      )
      .then((rows) => {
        if (active) setAvailable(rows);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (active) setAvailableLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tab, releaseService, ltsOnly, versions]);

  useEffect(() => {
    if (tab !== "logs") {
      if (liveLogs) {
        void api.stopLogStream();
      }
      return;
    }
    let active = true;
    api
      .getServiceLogs(selectedLogSvc)
      .then((lines) => {
        if (active) setLogs(lines);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : String(err));
      });

    let unlisten: (() => void) | undefined;
    if (liveLogs) {
      void api.startLogStream(selectedLogSvc, 120);
      api
        .onLogLines((payload) => {
          if (active && payload.service_id === selectedLogSvc) {
            setLogs(payload.lines);
          }
        })
        .then((fn) => {
          unlisten = fn;
        })
        .catch(() => {});
    } else {
      void api.stopLogStream();
    }

    return () => {
      active = false;
      unlisten?.();
      if (liveLogs) {
        void api.stopLogStream();
      }
    };
  }, [tab, selectedLogSvc, liveLogs]);

  const filteredServices = useMemo(() => {
    const q = serviceQuery.trim().toLowerCase();
    return services.filter((s) => {
      if (!showMissing && !s.installed && s.status === "not_installed") {
        return false;
      }
      if (category !== "all" && s.category !== category) {
        return false;
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        serviceDesc(s).toLowerCase().includes(q)
      );
    });
  }, [services, category, showMissing, serviceQuery, serviceDesc]);

  const daemonServices = useMemo(
    () =>
      services.filter(
        (s) => s.is_daemon && (s.installed || s.status === "running")
      ),
    [services]
  );

  useEffect(() => {
    if (
      daemonServices.length > 0 &&
      !daemonServices.some((s) => s.id === selectedLogSvc)
    ) {
      setSelectedLogSvc(daemonServices[0].id);
    }
  }, [daemonServices, selectedLogSvc]);

  const handleToggleService = async (svc: DetectedService) => {
    const key = `svc:${svc.id}:toggle`;
    if (isBusy(key)) return;
    setError(null);
    await runBusy(key, async () => {
      try {
        if (svc.managed_pid) {
          await api.stopService(svc.id);
        } else {
          await api.startService(svc.id);
        }
        await refreshAll();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  };

  const handleRestartService = async (svc: DetectedService) => {
    const key = `svc:${svc.id}:restart`;
    if (isBusy(key)) return;
    setError(null);
    await runBusy(key, async () => {
      try {
        await api.restartService(svc.id);
        await refreshAll();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  };

  const handleToggleEnabled = async (svc: DetectedService) => {
    const key = `svc:${svc.id}:enable`;
    if (isBusy(key)) return;
    setError(null);
    await runBusy(key, async () => {
      try {
        await api.setServiceEnabled(svc.id, !svc.enabled);
        await refreshAll();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  };

  const handleStartAll = async () => {
    if (isBusy("batch:start-all")) return;
    setError(null);
    setNotice(null);
    await runBusy("batch:start-all", async () => {
      try {
        const rep = await api.startEnabledServices();
        setNotice(
          t.services.startAllNotice(rep.affected.length, rep.skipped.length)
        );
        await refreshAll();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  };

  const handleStopAll = async () => {
    if (isBusy("batch:stop-all")) return;
    setError(null);
    setNotice(null);
    await runBusy("batch:stop-all", async () => {
      try {
        const rep = await api.stopAllManaged();
        setNotice(t.services.stopAllNotice(rep.affected.length));
        await refreshAll();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  };

  const handleUseVersion = async (v: InstalledVersion) => {
    const key = `ver:${v.service_id}-${v.version}:use`;
    if (isBusy(key)) return;
    setError(null);
    await runBusy(key, async () => {
      try {
        await api.useVersion(v.service_id, v.version);
        await refreshAll();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  };

  const handleInstallRelease = async (rel: AvailableRelease) => {
    setError(null);
    setNotice(null);
    const autoEnv = settings?.auto_write_env ?? true;
    try {
      await api.installVersion(rel.service_id, rel.version, autoEnv);
      setNotice(
        autoEnv
          ? t.versions.installedWithEnvNotice(rel.service_id, rel.version)
          : t.versions.installedNotice(rel.service_id, rel.version)
      );
      await refreshAll();
    } catch (err) {
      setInstallProgress(null);
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleToggleAutoWriteEnv = async (enabled: boolean) => {
    setError(null);
    try {
      const updated = await api.setAutoWriteEnv(enabled);
      setSettings(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleUninstallVersion = async (v: InstalledVersion) => {
    setError(null);
    try {
      const svc = services.find((s) => s.id === v.service_id);
      if (svc?.managed_pid && v.is_default) {
        await api.stopService(v.service_id);
      }
      await api.uninstallVersion(v.service_id, v.version);
      setConfirmUninstallVersionKey(null);
      setNotice(t.services.uninstalledNotice(v.service_id, v.version));
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleUninstallService = async (svc: DetectedService) => {
    if (!svc.default_version) return;
    setError(null);
    try {
      if (svc.managed_pid) {
        await api.stopService(svc.id);
      }
      await api.uninstallVersion(svc.id, svc.default_version);
      setConfirmUninstallServiceId(null);
      setNotice(t.services.uninstalledNotice(svc.name, svc.default_version));
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRevealPath = async (path: string) => {
    setError(null);
    try {
      await api.revealPath(path);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleOpenSystemApps = async () => {
    setError(null);
    try {
      await api.openSystemAppsSettings();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleOpenConfigDir = async (svcId: string) => {
    setError(null);
    try {
      await api.openServiceDir(svcId, "config");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleInitPostgres = async () => {
    if (isBusy("svc:postgres:initdb")) return;
    setError(null);
    setNotice(null);
    await runBusy("svc:postgres:initdb", async () => {
      try {
        const dir = await api.initPostgresDb();
        setNotice(t.services.initDbNotice(dir));
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  };

  const handleKillPortPid = async (pid: number) => {
    const key = `port:kill:${pid}`;
    if (isBusy(key)) return;
    setError(null);
    setNotice(null);
    await runBusy(key, async () => {
      try {
        await api.killPortProcess(pid);
        setConfirmKillPid(null);
        setNotice(t.ports.killedNotice(pid));
        await refreshAll();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  };

  const handleInitProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectPath.trim()) return;
    setError(null);
    try {
      await api.initProject(
        projectPath.trim(),
        projectName.trim() || undefined
      );
      setProjectPath("");
      setProjectName("");
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleAddSite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!siteDomain.trim() || !siteUpstream.trim()) return;
    setError(null);
    try {
      await api.addSite(
        siteDomain.trim(),
        siteUpstream.trim(),
        siteEngine,
        siteTls
      );
      setSiteDomain("");
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleToggleSite = async (site: SiteRecord) => {
    setError(null);
    try {
      await api.toggleSite(site.id, !site.enabled);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRemoveSite = async (site: SiteRecord) => {
    setError(null);
    try {
      await api.removeSite(site.id);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleIssueCert = async (site: SiteRecord) => {
    const key = `site:${site.id}:cert`;
    if (isBusy(key)) return;
    setError(null);
    await runBusy(key, async () => {
      try {
        await api.issueSiteCert(site.id);
        await refreshAll();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  };

  const handleSyncProxy = async () => {
    if (isBusy("sites:sync")) return;
    setError(null);
    await runBusy("sites:sync", async () => {
      try {
        const [res, hosts] = await Promise.all([
          api.syncProxyConfigs(),
          api.previewHosts(),
        ]);
        setSyncResult(res);
        setHostsPreview(hosts);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  };

  const handleWriteHosts = async () => {
    if (isBusy("sites:write-hosts")) return;
    setError(null);
    setNotice(null);
    await runBusy("sites:write-hosts", async () => {
      try {
        const res = await api.syncSystemHostsElevated();
        setNotice(t.sites.hostsWrittenNotice(res.domains.length, res.path));
        const hosts = await api.previewHosts();
        setHostsPreview(hosts);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  };

  const handleTrustCa = async () => {
    if (isBusy("sites:trust-ca")) return;
    setError(null);
    setNotice(null);
    await runBusy("sites:trust-ca", async () => {
      try {
        await api.installLocalCaElevated();
        setNotice(t.sites.caInstalledNotice);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  };

  const handleSaveManifestUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const updated = await api.setManifestUrl(manifestInput.trim() || null);
      setSettings(updated);
      setNotice(t.settings.manifestSaved);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCleanCache = async () => {
    setError(null);
    setNotice(null);
    try {
      const freed = await api.cleanCache();
      const mb = (freed / (1024 * 1024)).toFixed(2);
      setNotice(t.settings.cacheCleaned(mb));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleProjectUp = async (p: ProjectRecord) => {
    setError(null);
    setNotice(null);
    try {
      const rep = await api.projectUp(p.path);
      setNotice(
        t.projects.upNotice(
          rep.project_name,
          rep.started_services.length,
          rep.already_running.length
        )
      );
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleProjectDown = async (p: ProjectRecord) => {
    setError(null);
    setNotice(null);
    try {
      const rep = await api.projectDown(p.path);
      setNotice(t.projects.downNotice(rep.project_name, rep.stopped_services.length));
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRemoveProject = async (p: ProjectRecord) => {
    setError(null);
    try {
      await api.removeProject(p.id);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSaveUserEnv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!envKeyInput.trim()) return;
    setError(null);
    setNotice(null);
    try {
      const snap = await api.setUserEnvVar(envKeyInput.trim(), envValInput);
      setUserEnv(snap);
      setNotice(t.settings.envSavedNotice(envKeyInput.trim()));
      setEnvKeyInput("");
      setEnvValInput("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRemoveUserEnv = async (key: string) => {
    setError(null);
    setNotice(null);
    try {
      const snap = await api.removeUserEnvVar(key);
      setUserEnv(snap);
      setNotice(t.settings.envRemovedNotice(key));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleAddUserPath = async (dir: string) => {
    if (!dir.trim()) return;
    setError(null);
    setNotice(null);
    try {
      const snap = await api.addUserPath(dir.trim());
      setUserEnv(snap);
      setNotice(t.settings.envPathAddedNotice(dir.trim()));
      setEnvPathInput("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRemoveUserPath = async (dir: string) => {
    setError(null);
    setNotice(null);
    try {
      const snap = await api.removeUserPath(dir);
      setUserEnv(snap);
      setNotice(t.settings.envPathRemovedNotice(dir));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleClearLogs = async () => {
    if (!confirmClearLogs) {
      setConfirmClearLogs(true);
      window.setTimeout(() => setConfirmClearLogs(false), 3000);
      return;
    }
    setConfirmClearLogs(false);
    setError(null);
    try {
      await api.clearServiceLogs(selectedLogSvc);
      setLogs([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCopyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(t.sites.copiedNotice);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handlePickProjectDir = async () => {
    setError(null);
    try {
      const picked = await api.pickDirectory();
      if (picked) {
        setProjectPath(picked);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCheckUpdate = async () => {
    setError(null);
    setCheckingUpdate(true);
    try {
      const info = await api.checkForUpdate();
      setUpdateInfo(info);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleExportBackup = async () => {
    if (isBusy("settings:export")) return;
    setError(null);
    setNotice(null);
    await runBusy("settings:export", async () => {
      try {
        const raw = await api.exportConfigBackup();
        setBackupJson(raw);
        try {
          await navigator.clipboard.writeText(raw);
        } catch {
          // Clipboard optional in headless previews.
        }
        setNotice(t.settings.backupExportedNotice);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  };

  const handleImportBackup = async () => {
    if (!backupJson.trim() || isBusy("settings:import")) return;
    setError(null);
    setNotice(null);
    await runBusy("settings:import", async () => {
      try {
        await api.importConfigBackup(backupJson);
        setNotice(t.settings.backupImportedNotice);
        await refreshAll();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  };

  const navItems: { id: Tab; icon: typeof Gauge }[] = [
    { id: "overview", icon: Gauge },
    { id: "services", icon: Box },
    { id: "versions", icon: Layers },
    { id: "sites", icon: Globe },
    { id: "projects", icon: FolderKanban },
    { id: "ports", icon: Network },
    { id: "logs", icon: ScrollText },
    { id: "settings", icon: Settings },
  ];

  return (
    <div
      className={`flex h-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100 ${
        api.isDesktop() && !isMaximized
          ? "border border-zinc-600/80 ring-1 ring-inset ring-white/5"
          : ""
      }`}
    >
      {api.isDesktop() && (
        <div
          data-tauri-drag-region
          onMouseDown={(e) => {
            if (e.button !== 0 || e.detail !== 1) return;
            const target = e.target as HTMLElement | null;
            if (target?.closest("button")) return;
            void getCurrentWindow().startDragging();
          }}
          onDoubleClick={(e) => {
            const target = e.target as HTMLElement | null;
            if (target?.closest("button")) return;
            void getCurrentWindow().toggleMaximize();
          }}
          className="flex h-9 shrink-0 cursor-default select-none items-center justify-between border-b border-zinc-800 bg-zinc-900/90 pl-3"
        >
          <div className="pointer-events-none flex items-center gap-2 text-xs font-medium text-zinc-300">
            <div className="flex h-5 w-5 items-center justify-center rounded bg-orange-500/15 text-orange-400 ring-1 ring-orange-500/30">
              <Terminal className="h-3 w-3" />
            </div>
            <span>OxEnv</span>
          </div>
          <div className="flex h-full items-center">
            <button
              onClick={() => void getCurrentWindow().minimize()}
              aria-label={t.window.minimize}
              className="flex h-full w-11 items-center justify-center text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => void getCurrentWindow().toggleMaximize()}
              aria-label={t.window.maximize}
              className="flex h-full w-11 items-center justify-center text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
            >
              {isMaximized ? (
                <Copy className="h-3 w-3" />
              ) : (
                <Square className="h-3 w-3" />
              )}
            </button>
            <button
              onClick={() => void getCurrentWindow().close()}
              aria-label={t.window.close}
              className="flex h-full w-11 items-center justify-center text-zinc-400 transition-colors hover:bg-red-600 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden">
      <aside className="flex w-56 shrink-0 flex-col border-r border-zinc-800 bg-zinc-950 px-3 py-4">
        <div className="mb-6 flex items-center gap-2.5 px-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-500/15 text-orange-400 ring-1 ring-orange-500/30">
            <Terminal className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight">OxEnv</div>
            <div className="text-[11px] text-zinc-500">{t.brandSubtitle}</div>
          </div>
        </div>

        <nav className="flex flex-1 flex-col gap-1">
          {navItems.map(({ id, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors ${
                  active
                    ? "bg-zinc-800/80 text-white"
                    : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
                }`}
              >
                <Icon className="h-4 w-4" />
                {t.nav[id]}
              </button>
            );
          })}
        </nav>

        <div className="mt-auto rounded-lg border border-zinc-800/80 bg-zinc-900/50 p-3 text-xs text-zinc-400">
          <div className="flex items-center justify-between gap-2 font-medium text-zinc-200">
            <span className="inline-flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5 text-orange-400" />
              {api.isDesktop() ? t.nativeEngine : t.browserPreview}
            </span>
            <span className="font-mono text-[10px] text-zinc-500">
              v{updateInfo?.current_version ?? appVersion}
            </span>
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">
            {summary
              ? `${summary.running_count} ${t.overview.running}`
              : t.loading}
          </div>
        </div>
      </aside>

      <main className="flex flex-1 flex-col overflow-hidden">
        <header className="flex items-center justify-between border-b border-zinc-800/80 px-6 py-4">
          <div>
            <h1 className="text-lg font-semibold tracking-tight">
              {t.nav[tab]}
            </h1>
            <p className="text-xs text-zinc-400">
              {summary
                ? `${summary.os} · ${summary.arch} · ${summary.cpu_count} CPUs`
                : t.inspectingHost}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setLocale((l) => (l === "en" ? "zh" : "en"))}
              className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
            >
              {locale === "en" ? "中文" : "EN"}
            </button>
            <button
              onClick={() => void refreshAll()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              {t.refresh}
            </button>
          </div>
        </header>

        <div className="oxenv-scroll flex-1 overflow-y-auto p-6">
          {error && (
            <div className="mb-4 flex items-start justify-between gap-3 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200">
              <span className="break-words">{error}</span>
              <button
                onClick={() => setError(null)}
                aria-label={t.dismissError}
                className="shrink-0 rounded p-0.5 text-red-300 hover:bg-red-500/20"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {notice && (
            <div className="mb-4 flex items-start justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
              <span className="break-words">{notice}</span>
              <button
                onClick={() => setNotice(null)}
                aria-label={t.dismissNotice}
                className="shrink-0 rounded p-0.5 text-emerald-300 hover:bg-emerald-500/20"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {tab === "overview" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    label: t.overview.installed,
                    value: summary?.installed_count ?? 0,
                    sub: t.overview.ofCatalog(services.length),
                  },
                  {
                    label: t.overview.running,
                    value: summary?.running_count ?? 0,
                    sub: t.overview.managedByOxenv(
                      summary?.managed_running_count ?? 0
                    ),
                  },
                  {
                    label: t.overview.localVersions,
                    value: summary?.installed_version_count ?? 0,
                    sub: t.overview.underOxenvApps,
                  },
                  {
                    label: t.overview.memory,
                    value: summary
                      ? `${Math.round(
                          (summary.used_memory_mb /
                            Math.max(summary.total_memory_mb, 1)) *
                            100
                        )}%`
                      : "-",
                    sub: summary
                      ? `${summary.used_memory_mb} / ${summary.total_memory_mb} MB`
                      : "",
                  },
                ].map((card) => (
                  <div
                    key={card.label}
                    className="rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4"
                  >
                    <div className="text-xs text-zinc-400">{card.label}</div>
                    <div className="mt-2 text-2xl font-semibold tabular-nums">
                      {card.value}
                    </div>
                    <div className="mt-1 text-[11px] text-zinc-500">
                      {card.sub}
                    </div>
                  </div>
                ))}
              </div>

              {currentEnv?.project_name && (
                <section className="rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4">
                  <div className="flex items-center justify-between">
                    <div className="text-sm font-medium">
                      {t.overview.activeWorkspace(currentEnv.project_name)}
                    </div>
                    <span className="font-mono text-[11px] text-zinc-500">
                      {currentEnv.config_path}
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {currentEnv.resolved_runtimes.map((r) => (
                      <span
                        key={r.service_id}
                        className="rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 font-mono text-xs text-zinc-200"
                      >
                        {r.service_id} {r.resolved_version}{" "}
                        <span className="text-zinc-500">
                          (
                          {r.source === "project"
                            ? t.overview.sourceProject
                            : t.overview.sourceDefault}
                          )
                        </span>
                      </span>
                    ))}
                    {Object.entries(currentEnv.missing_runtimes).map(
                      ([id, ver]) => (
                        <span
                          key={id}
                          className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 font-mono text-xs text-amber-300"
                        >
                          {id} {ver} ({t.overview.missingTag})
                        </span>
                      )
                    )}
                  </div>
                </section>
              )}

              <section className="rounded-xl border border-zinc-800/80 bg-zinc-900/40">
                <div className="border-b border-zinc-800/80 px-4 py-3 text-sm font-medium">
                  {t.overview.detectedDaemons}
                </div>
                <div className="divide-y divide-zinc-800/60">
                  {daemonServices.length === 0 ? (
                    <div className="p-6 text-center text-xs text-zinc-500">
                      {t.overview.noInstalledDaemons}
                    </div>
                  ) : (
                    daemonServices.map((svc) => (
                      <div
                        key={svc.id}
                        className="flex items-center justify-between px-4 py-3"
                      >
                        <div className="flex items-center gap-3">
                          <ServiceIcon id={svc.id} size="sm" />
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-medium">
                                {svc.name}
                              </span>
                              <OriginBadge
                                origin={svc.origin}
                                locale={locale}
                              />
                            </div>
                            <div className="text-xs text-zinc-500">
                              {svc.owner_pid
                                ? `PID ${svc.owner_pid}${
                                    svc.owner_process
                                      ? ` · ${svc.owner_process}`
                                      : ""
                                  }`
                                : (svc.version ?? serviceDesc(svc))}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          {svc.port && (
                            <span className="font-mono text-xs text-zinc-400">
                              :{svc.port}
                            </span>
                          )}
                          <StatusBadge status={svc.status} locale={locale} />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>
          )}

          {tab === "services" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  {(
                    Object.keys(t.categories) as (ServiceCategory | "all")[]
                  ).map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setCategory(cat)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                        category === cat
                          ? "border-orange-500/40 bg-orange-500/15 text-orange-300"
                          : "border-zinc-800 bg-zinc-900/50 text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {t.categories[cat]}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    value={serviceQuery}
                    onChange={(e) => setServiceQuery(e.target.value)}
                    placeholder={t.services.searchPlaceholder}
                    className="w-40 rounded-lg border border-zinc-800 bg-zinc-900/60 px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-orange-500/50"
                  />
                  <label className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
                    <input
                      type="checkbox"
                      checked={showMissing}
                      onChange={(e) => setShowMissing(e.target.checked)}
                      className="accent-orange-500"
                    />
                    {t.services.showMissing}
                  </label>
                  <button
                    onClick={() => void handleStartAll()}
                    disabled={isBusy("batch:start-all")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-medium text-zinc-950 transition-colors hover:bg-orange-400 disabled:cursor-wait disabled:opacity-60"
                  >
                    <Play className="h-3.5 w-3.5" />
                    {t.services.startAll}
                  </button>
                  <button
                    onClick={() => void handleStopAll()}
                    disabled={isBusy("batch:stop-all")}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-700 disabled:cursor-wait disabled:opacity-60"
                  >
                    <Square className="h-3.5 w-3.5" />
                    {t.services.stopAll}
                  </button>
                </div>
              </div>

              {filteredServices.length === 0 ? (
                <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-6 text-center text-xs text-zinc-500">
                  {t.services.emptyFiltered}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                  {filteredServices.map((svc) => (
                    <div
                      key={svc.id}
                      className="flex flex-col justify-between rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <ServiceIcon id={svc.id} size="md" />
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold">
                                {svc.name}
                              </span>
                              <OriginBadge
                                origin={svc.origin}
                                locale={locale}
                              />
                              <span className="text-[11px] uppercase tracking-wider text-zinc-500">
                                {t.categories[svc.category]}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-zinc-400">
                              {serviceDesc(svc)}
                            </p>
                          </div>
                        </div>
                        <StatusBadge status={svc.status} locale={locale} />
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/60 pt-3 text-xs">
                        <span
                          className="min-w-0 flex-1 truncate font-mono text-zinc-500"
                          title={svc.version ?? svc.binary_path ?? undefined}
                        >
                          {svc.default_version
                            ? t.services.defaultPrefix(svc.default_version)
                            : svc.version ??
                              (svc.installed
                                ? (svc.binary_path ?? t.status.installed)
                                : t.services.notDetected)}
                        </span>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {svc.is_daemon && (
                            <>
                              <button
                                onClick={() => void handleToggleEnabled(svc)}
                                disabled={isBusy(`svc:${svc.id}:enable`)}
                                className={`rounded-md border px-2 py-1 text-xs font-medium transition-colors disabled:cursor-wait disabled:opacity-60 ${
                                  svc.enabled
                                    ? "border-orange-500/40 bg-orange-500/15 text-orange-300"
                                    : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                                }`}
                              >
                                {svc.enabled
                                  ? t.services.enabled
                                  : t.services.enable}
                              </button>
                              {svc.installed && svc.managed_pid && (
                                <button
                                  onClick={() => void handleRestartService(svc)}
                                  disabled={isBusy(`svc:${svc.id}:restart`)}
                                  className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-100 hover:bg-zinc-700 disabled:cursor-wait disabled:opacity-60"
                                >
                                  <RotateCw className="h-3 w-3" />{" "}
                                  {t.services.restart}
                                </button>
                              )}
                              {svc.installed && (
                                <button
                                  onClick={() => void handleToggleService(svc)}
                                  disabled={
                                    svc.origin === "external" ||
                                    isBusy(`svc:${svc.id}:toggle`)
                                  }
                                  title={
                                    svc.origin === "external"
                                      ? t.services.externalTooltip
                                      : undefined
                                  }
                                  className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-100 hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  {svc.managed_pid ? (
                                    <>
                                      <Square className="h-3 w-3" />{" "}
                                      {t.services.stop}
                                    </>
                                  ) : (
                                    <>
                                      <Play className="h-3 w-3" />{" "}
                                      {t.services.start}
                                    </>
                                  )}
                                </button>
                              )}
                            </>
                          )}
                          {svc.is_daemon && svc.installed && (
                            <>
                              <button
                                onClick={() => void handleOpenConfigDir(svc.id)}
                                title={t.services.openConfig}
                                className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                              >
                                <FolderOpen className="h-3 w-3" />
                              </button>
                              {svc.id === "postgres" && (
                                <button
                                  onClick={() => void handleInitPostgres()}
                                  disabled={isBusy("svc:postgres:initdb")}
                                  className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-300 hover:border-zinc-700 hover:text-zinc-100 disabled:cursor-wait disabled:opacity-60"
                                >
                                  {t.services.initDb}
                                </button>
                              )}
                            </>
                          )}
                          {svc.installed && (
                            <button
                              onClick={() =>
                                setConfirmUninstallServiceId((prev) =>
                                  prev === svc.id ? null : svc.id
                                )
                              }
                              title={t.services.uninstall}
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                                confirmUninstallServiceId === svc.id
                                  ? "border-red-500/40 bg-red-500/15 text-red-300"
                                  : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-red-500/40 hover:text-red-300"
                              }`}
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>{t.services.uninstall}</span>
                            </button>
                          )}
                        </div>
                      </div>
                      {confirmUninstallServiceId === svc.id && (
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/25 bg-red-950/20 px-3 py-2 text-xs">
                          {svc.default_version ? (
                            <>
                              <span className="text-red-200">
                                {t.services.confirmUninstallManaged(
                                  svc.name,
                                  svc.default_version
                                )}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  onClick={() =>
                                    void handleUninstallService(svc)
                                  }
                                  className="rounded-md bg-red-600 px-2.5 py-1 font-medium text-white hover:bg-red-500"
                                >
                                  {t.services.confirmUninstall}
                                </button>
                                <button
                                  onClick={() =>
                                    setConfirmUninstallServiceId(null)
                                  }
                                  className="rounded-md border border-zinc-700 px-2 py-1 text-zinc-300 hover:bg-zinc-800"
                                >
                                  {t.services.cancel}
                                </button>
                              </div>
                            </>
                          ) : (
                            <>
                              <span className="text-zinc-300">
                                {t.services.externalUninstallHint}
                              </span>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  onClick={() => void handleOpenSystemApps()}
                                  className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1 text-zinc-100 hover:bg-zinc-700"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                  {t.services.systemUninstall}
                                </button>
                                {svc.binary_path && (
                                  <button
                                    onClick={() =>
                                      void handleRevealPath(svc.binary_path!)
                                    }
                                    className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1 text-zinc-100 hover:bg-zinc-700"
                                  >
                                    <FolderOpen className="h-3 w-3" />
                                    {t.services.openLocation}
                                  </button>
                                )}
                                <button
                                  onClick={() =>
                                    setConfirmUninstallServiceId(null)
                                  }
                                  className="rounded-md border border-zinc-800 px-2 py-1 text-zinc-400 hover:text-zinc-200"
                                >
                                  {t.services.cancel}
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === "versions" && (
            <div className="space-y-6">
              {installProgress && (
                <div className="rounded-xl border border-orange-500/30 bg-orange-500/10 p-4 text-xs text-orange-200">
                  <div className="flex items-center justify-between font-medium">
                    <span>
                      {t.versions.phaseLabels[installProgress.phase]}:{" "}
                      {installProgress.service_id} {installProgress.version}
                    </span>
                    {installProgress.phase === "downloading" &&
                      installProgress.total_bytes && (
                        <span>
                          {Math.round(
                            (installProgress.downloaded_bytes /
                              installProgress.total_bytes) *
                              100
                          )}
                          %
                        </span>
                      )}
                  </div>
                  {installProgress.phase === "downloading" &&
                    installProgress.total_bytes && (
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-900">
                        <div
                          className="h-full bg-orange-400 transition-all"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round(
                                (installProgress.downloaded_bytes /
                                  installProgress.total_bytes) *
                                  100
                              )
                            )}%`,
                          }}
                        />
                      </div>
                    )}
                </div>
              )}

              <section className="overflow-hidden rounded-xl border border-zinc-800/80 bg-zinc-900/40">
                <div className="border-b border-zinc-800/80 px-4 py-3 text-sm font-medium">
                  {t.versions.installedLocal}
                </div>
                {versions.length === 0 ? (
                  <div className="p-6 text-center text-xs text-zinc-500">
                    {t.versions.emptyLocal}{" "}
                    <code className="text-zinc-300">OXENV_HOME/apps</code>
                  </div>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-zinc-800/80 text-zinc-400">
                      <tr>
                        <th className="px-4 py-3 font-medium">
                          {t.versions.colService}
                        </th>
                        <th className="px-4 py-3 font-medium">
                          {t.versions.colVersion}
                        </th>
                        <th className="px-4 py-3 font-medium">
                          {t.versions.colBinDir}
                        </th>
                        <th className="px-4 py-3 text-right font-medium">
                          {t.versions.colAction}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/60">
                      {versions.map((v) => (
                        <tr key={`${v.service_id}-${v.version}`}>
                          <td className="px-4 py-3 font-medium text-zinc-200">
                            <div className="flex items-center gap-2">
                              <ServiceIcon id={v.service_id} size="xs" />
                              <span>{v.service_id}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono text-zinc-300">
                            {v.version}
                          </td>
                          <td className="px-4 py-3 font-mono text-zinc-500">
                            {v.bin_dir}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              {v.is_default ? (
                                <span className="rounded border border-orange-500/30 bg-orange-500/15 px-2 py-0.5 text-[11px] font-medium text-orange-300">
                                  {t.versions.defaultBadge}
                                </span>
                              ) : (
                                <button
                                  onClick={() => void handleUseVersion(v)}
                                  className="rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700"
                                >
                                  {t.versions.setDefault}
                                </button>
                              )}
                              {(userEnv?.managed_paths ?? []).includes(v.bin_dir) ? (
                                <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                                  {t.versions.inPathBadge}
                                </span>
                              ) : (
                                <button
                                  onClick={() => void handleAddUserPath(v.bin_dir)}
                                  className="rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700"
                                >
                                  {t.settings.envAddPath}
                                </button>
                              )}
                              {confirmUninstallVersionKey ===
                              `${v.service_id}-${v.version}` ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    onClick={() => void handleUninstallVersion(v)}
                                    className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-500"
                                  >
                                    {t.versions.confirmUninstall}
                                  </button>
                                  <button
                                    onClick={() =>
                                      setConfirmUninstallVersionKey(null)
                                    }
                                    className="rounded-md border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
                                  >
                                    {t.versions.cancel}
                                  </button>
                                </div>
                              ) : (
                                <button
                                  onClick={() =>
                                    setConfirmUninstallVersionKey(
                                      `${v.service_id}-${v.version}`
                                    )
                                  }
                                  className="rounded-md border border-zinc-800 px-2.5 py-1 text-xs text-zinc-400 hover:border-red-500/40 hover:text-red-300"
                                >
                                  {t.versions.uninstall}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>

              <section className="overflow-hidden rounded-xl border border-zinc-800/80 bg-zinc-900/40">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 px-4 py-3">
                  <div className="flex flex-wrap items-center gap-4">
                    <div className="text-sm font-medium">
                      {t.versions.availableReleases}
                    </div>
                    <label className="inline-flex items-center gap-1.5 text-xs text-zinc-300">
                      <input
                        type="checkbox"
                        checked={settings?.auto_write_env ?? true}
                        onChange={(e) =>
                          void handleToggleAutoWriteEnv(e.target.checked)
                        }
                        className="accent-orange-500"
                      />
                      {t.versions.autoEnvInstall}
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {supportedReleaseServices.map((svc) => {
                      const label =
                        services.find((item) => item.id === svc)?.name ??
                        svc.charAt(0).toUpperCase() + svc.slice(1);
                      return (
                        <button
                          key={svc}
                          onClick={() => setReleaseService(svc)}
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium transition-colors ${
                            releaseService === svc
                              ? "border-orange-500/40 bg-orange-500/15 text-orange-300"
                              : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                          }`}
                        >
                          <ServiceIcon id={svc} size="xs" />
                          {label}
                        </button>
                      );
                    })}
                    <label
                      className={`ml-2 inline-flex min-w-[4.5rem] items-center gap-1.5 text-zinc-400 ${
                        releaseService === "node"
                          ? "visible"
                          : "invisible pointer-events-none"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={ltsOnly}
                        onChange={(e) => setLtsOnly(e.target.checked)}
                        className="accent-orange-500"
                      />
                      {t.versions.ltsOnly}
                    </label>
                  </div>
                </div>
                <div className="oxenv-scroll min-h-[320px] overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-zinc-800/80 text-zinc-400">
                      <tr>
                        <th className="px-4 py-3 font-medium">
                          {t.versions.colVersion}
                        </th>
                        <th className="px-4 py-3 font-medium">
                          {t.versions.colChannel}
                        </th>
                        <th className="px-4 py-3 font-medium">
                          {t.versions.colReleased}
                        </th>
                        <th className="px-4 py-3 text-right font-medium">
                          {t.versions.colAction}
                        </th>
                      </tr>
                    </thead>
                    <tbody
                      className={`divide-y divide-zinc-800/60 transition-opacity duration-150 ${
                        availableLoading && available.length > 0
                          ? "opacity-50"
                          : "opacity-100"
                      }`}
                    >
                      {availableLoading && available.length === 0 ? (
                        <tr>
                          <td
                            colSpan={4}
                            className="px-4 py-12 text-center text-zinc-500"
                          >
                            {t.loading}
                          </td>
                        </tr>
                      ) : available.length === 0 ? (
                        <tr>
                          <td
                            colSpan={4}
                            className="px-4 py-12 text-center text-zinc-500"
                          >
                            -
                          </td>
                        </tr>
                      ) : (
                        available.map((rel) => (
                          <tr key={`${rel.service_id}-${rel.version}`}>
                            <td className="px-4 py-3 font-mono text-zinc-200">
                              {rel.version}
                            </td>
                            <td className="px-4 py-3 text-zinc-400">
                              {rel.lts
                                ? t.versions.channelLts
                                : t.versions.channelStable}
                            </td>
                            <td className="px-4 py-3 text-zinc-500">
                              {rel.released_at ?? "-"}
                            </td>
                            <td className="px-4 py-3 text-right">
                              {rel.installed ? (
                                <span className="text-[11px] text-emerald-400">
                                  {t.versions.installedBadge}
                                </span>
                              ) : (
                                <button
                                  onClick={() => void handleInstallRelease(rel)}
                                  disabled={installProgress !== null}
                                  className="rounded-md bg-orange-500 px-2.5 py-1 text-xs font-medium text-zinc-950 hover:bg-orange-400 disabled:opacity-40"
                                >
                                  {t.versions.install}
                                </button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {tab === "sites" && (
            <div className="space-y-6">
              <form
                onSubmit={handleAddSite}
                className="flex flex-col gap-3 rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4 sm:flex-row sm:items-center"
              >
                <input
                  value={siteDomain}
                  onChange={(e) => setSiteDomain(e.target.value)}
                  placeholder={t.sites.domainPlaceholder}
                  className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 outline-none focus:border-orange-500/50"
                />
                <input
                  value={siteUpstream}
                  onChange={(e) => setSiteUpstream(e.target.value)}
                  placeholder={t.sites.upstreamPlaceholder}
                  className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-orange-500/50"
                />
                <select
                  value={siteEngine}
                  onChange={(e) => setSiteEngine(e.target.value as ProxyEngine)}
                  className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 outline-none"
                >
                  <option value="caddy">Caddy</option>
                  <option value="nginx">Nginx</option>
                </select>
                <label className="inline-flex items-center gap-1.5 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={siteTls}
                    onChange={(e) => setSiteTls(e.target.checked)}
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
                  <span className="text-sm font-medium">
                    {t.sites.localSites}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => void handleTrustCa()}
                      disabled={isBusy("sites:trust-ca")}
                      className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1 text-xs font-medium text-zinc-100 hover:bg-zinc-700 disabled:cursor-wait disabled:opacity-60"
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                      {t.sites.trustCa}
                    </button>
                    <button
                      onClick={() => void handleWriteHosts()}
                      disabled={isBusy("sites:write-hosts")}
                      className="rounded-md border border-orange-500/40 bg-orange-500/15 px-3 py-1 text-xs font-medium text-orange-300 hover:bg-orange-500/25 disabled:cursor-wait disabled:opacity-60"
                    >
                      {t.sites.writeHosts}
                    </button>
                    <button
                      onClick={() => void handleSyncProxy()}
                      disabled={isBusy("sites:sync")}
                      className="rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1 text-xs font-medium text-zinc-100 hover:bg-zinc-700 disabled:cursor-wait disabled:opacity-60"
                    >
                      {t.sites.syncAndPreview}
                    </button>
                  </div>
                </div>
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
                              void api.openExternalUrl(
                                `${site.tls ? "https" : "http"}://${site.domain}`
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700"
                          >
                            <ExternalLink className="h-3 w-3" />
                            {t.sites.openSite}
                          </button>
                          <button
                            onClick={() => void handleIssueCert(site)}
                            disabled={isBusy(`site:${site.id}:cert`)}
                            className="rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700 disabled:cursor-wait disabled:opacity-60"
                          >
                            {t.sites.issueCert}
                          </button>
                          <button
                            onClick={() => void handleToggleSite(site)}
                            className="rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700"
                          >
                            {site.enabled ? t.sites.disable : t.sites.enable}
                          </button>
                          <button
                            onClick={() => void handleRemoveSite(site)}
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
                          onClick={() => setProxyPreviewTab("caddy")}
                          className={`rounded border px-2 py-0.5 text-[11px] font-medium ${
                            proxyPreviewTab === "caddy"
                              ? "border-orange-500/40 bg-orange-500/15 text-orange-300"
                              : "border-zinc-800 text-zinc-400 hover:text-zinc-200"
                          }`}
                        >
                          {t.sites.caddyfileTitle(syncResult.caddy_site_count)}
                        </button>
                        <button
                          onClick={() => setProxyPreviewTab("nginx")}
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
                          void handleCopyText(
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
                        onClick={() => void handleCopyText(hostsPreview)}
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
          )}

          {tab === "projects" && (
            <div className="space-y-6">
              <form
                onSubmit={handleInitProject}
                className="flex flex-col gap-3 rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4 sm:flex-row"
              >
                <div className="flex flex-1 gap-2">
                  <input
                    value={projectPath}
                    onChange={(e) => setProjectPath(e.target.value)}
                    placeholder={t.projects.pathPlaceholder}
                    className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 outline-none focus:border-orange-500/50"
                  />
                  <button
                    type="button"
                    onClick={() => void handlePickProjectDir()}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    {t.projects.browseBtn}
                  </button>
                </div>
                <input
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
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
                        <div className="font-mono text-xs text-zinc-500">
                          {p.path}
                        </div>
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
                            onClick={() => void handleProjectUp(p)}
                            className="rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-100 hover:bg-zinc-700"
                          >
                            {t.projects.up}
                          </button>
                          <button
                            onClick={() => void handleProjectDown(p)}
                            className="rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-100 hover:bg-zinc-700"
                          >
                            {t.projects.down}
                          </button>
                          <button
                            onClick={() => void handleRemoveProject(p)}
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
          )}

          {tab === "ports" && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <input
                  value={portQuery}
                  onChange={(e) => setPortQuery(e.target.value)}
                  placeholder={t.ports.searchPlaceholder}
                  className="w-full max-w-sm rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-1.5 text-xs text-zinc-100 outline-none focus:border-orange-500/50"
                />
              </div>
              <div className="overflow-hidden rounded-xl border border-zinc-800/80 bg-zinc-900/40">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-800/80 text-zinc-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">
                        {t.ports.colPort}
                      </th>
                      <th className="px-4 py-3 font-medium">
                        {t.ports.colService}
                      </th>
                      <th className="px-4 py-3 font-medium">
                        {t.ports.colOrigin}
                      </th>
                      <th className="px-4 py-3 font-medium">
                        {t.ports.colPidProcess}
                      </th>
                      <th className="px-4 py-3 font-medium">
                        {t.ports.colState}
                      </th>
                      <th className="px-4 py-3 text-right font-medium">
                        {t.ports.colAction}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/60">
                    {ports
                      .filter((p) => {
                        const q = portQuery.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          String(p.port).includes(q) ||
                          (p.service_name ?? "").toLowerCase().includes(q) ||
                          (p.process_name ?? "").toLowerCase().includes(q) ||
                          String(p.pid ?? "").includes(q)
                        );
                      })
                      .map((p) => (
                        <tr key={p.port}>
                          <td className="px-4 py-3 font-mono text-zinc-200">
                            {p.port}
                          </td>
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
                              ? `${p.pid}${
                                  p.process_name ? ` (${p.process_name})` : ""
                                }`
                              : "-"}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={
                                p.listening
                                  ? "text-emerald-400"
                                  : "text-zinc-500"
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
                                    onClick={() =>
                                      void handleKillPortPid(p.pid!)
                                    }
                                    disabled={isBusy(`port:kill:${p.pid}`)}
                                    className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-60"
                                  >
                                    {t.ports.confirmKill}
                                  </button>
                                  <button
                                    onClick={() => setConfirmKillPid(null)}
                                    className="rounded-md border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
                                  >
                                    {t.ports.cancel}
                                  </button>
                                </div>
                              ) : (
                                <button
                                  onClick={() => setConfirmKillPid(p.pid!)}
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
          )}

          {tab === "logs" && (
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <select
                  value={selectedLogSvc}
                  onChange={(e) => setSelectedLogSvc(e.target.value)}
                  className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-100 outline-none"
                >
                  {daemonServices.map((svc) => (
                    <option key={svc.id} value={svc.id}>
                      {svc.name}
                    </option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-1.5 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={liveLogs}
                    onChange={(e) => setLiveLogs(e.target.checked)}
                    className="accent-orange-500"
                  />
                  {t.logs.liveStream}
                </label>
                <div className="ml-auto flex items-center gap-2">
                  <button
                    onClick={() => void handleCopyText(logs.join("\n"))}
                    disabled={logs.length === 0}
                    className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
                  >
                    <Copy className="h-3 w-3" />
                    {t.logs.copyLogs}
                  </button>
                  <button
                    onClick={() => void api.openLogsDir()}
                    className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700"
                  >
                    <FolderOpen className="h-3 w-3" />
                    {t.logs.openFolder}
                  </button>
                  <button
                    onClick={() => void handleClearLogs()}
                    className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                      confirmClearLogs
                        ? "border-red-500/60 bg-red-500/20 text-red-200"
                        : "border-zinc-800 text-zinc-400 hover:border-red-500/40 hover:text-red-300"
                    }`}
                  >
                    {confirmClearLogs
                      ? t.logs.confirmClear
                      : t.logs.clearLogs}
                  </button>
                </div>
              </div>
              <pre className="min-h-64 overflow-x-auto rounded-xl border border-zinc-800/80 bg-zinc-950 p-4 font-mono text-xs leading-relaxed text-zinc-300">
                {logs.length > 0
                  ? logs.join("\n")
                  : t.logs.emptyLogs(selectedLogSvc)}
              </pre>
            </div>
          )}

          {tab === "settings" && (
            <div className="space-y-6">
              <section className="flex items-center justify-between rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4">
                <div>
                  <div className="text-sm font-medium">
                    {t.settings.languageTitle}
                  </div>
                  <div className="mt-1 text-xs text-zinc-500">
                    {t.settings.languageDesc}
                  </div>
                </div>
                <div className="flex gap-2">
                  {(["zh", "en"] as const).map((lang) => (
                    <button
                      key={lang}
                      onClick={() => setLocale(lang)}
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

              <section className="rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4">
                <div className="text-sm font-medium">{t.settings.dataDir}</div>
                <div className="mt-2 font-mono text-xs text-zinc-400">
                  {settings?.oxenv_home ?? summary?.oxenv_home ?? "-"}
                </div>
              </section>

              <form
                onSubmit={handleSaveManifestUrl}
                className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4"
              >
                <div className="text-sm font-medium">
                  {t.settings.mirrorTitle}
                </div>
                <p className="text-xs text-zinc-500">
                  {t.settings.mirrorDesc}
                </p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    value={manifestInput}
                    onChange={(e) => setManifestInput(e.target.value)}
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
                  <div className="text-sm font-medium">
                    {t.settings.envTitle}
                  </div>
                  <p className="mt-1 text-xs text-zinc-500">
                    {t.settings.envDesc}
                  </p>
                </div>

                <label className="inline-flex items-center gap-2 rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-3 py-2 text-xs text-zinc-200">
                  <input
                    type="checkbox"
                    checked={settings?.auto_write_env ?? true}
                    onChange={(e) =>
                      void handleToggleAutoWriteEnv(e.target.checked)
                    }
                    className="accent-orange-500"
                  />
                  {t.settings.autoWriteLabel}
                </label>

                <form
                  onSubmit={handleSaveUserEnv}
                  className="flex flex-col gap-2 sm:flex-row"
                >
                  <input
                    value={envKeyInput}
                    onChange={(e) => setEnvKeyInput(e.target.value)}
                    placeholder={t.settings.envKeyPlaceholder}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-orange-500/50 sm:w-56"
                  />
                  <input
                    value={envValInput}
                    onChange={(e) => setEnvValInput(e.target.value)}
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
                  <div className="text-xs text-zinc-500">
                    {t.settings.envEmptyVars}
                  </div>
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
                          onClick={() => void handleRemoveUserEnv(k)}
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
                    onChange={(e) => setEnvPathInput(e.target.value)}
                    placeholder={t.settings.envPathPlaceholder}
                    className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-orange-500/50"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddUserPath(envPathInput)}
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
                        <span className="truncate font-mono text-zinc-300">
                          {dir}
                        </span>
                        <button
                          onClick={() => void handleRemoveUserPath(dir)}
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
                  <div className="text-sm font-medium">
                    {t.settings.updateTitle}
                  </div>
                  <div className="mt-1 text-xs text-zinc-500">
                    {updateInfo
                      ? !updateInfo.has_published_release
                        ? t.settings.updateNoRelease(updateInfo.current_version)
                        : updateInfo.update_available
                          ? t.settings.updateAvailable(
                              updateInfo.latest_version ?? ""
                            )
                          : t.settings.updateUpToDate(
                              updateInfo.current_version
                            )
                      : t.settings.updateCurrent("0.1.0")}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {updateInfo?.update_available && (
                    <button
                      onClick={() =>
                        void api.openExternalUrl(updateInfo.release_url)
                      }
                      className="inline-flex items-center gap-1 rounded-md bg-orange-500 px-3 py-1.5 text-xs font-medium text-zinc-950 hover:bg-orange-400"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      {t.settings.openReleaseBtn}
                    </button>
                  )}
                  <button
                    onClick={() => void handleCheckUpdate()}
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
                    <div className="text-sm font-medium">
                      {t.settings.backupTitle}
                    </div>
                    <div className="mt-1 text-xs text-zinc-500">
                      {t.settings.backupDesc}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => void handleExportBackup()}
                      disabled={isBusy("settings:export")}
                      className="rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700 disabled:opacity-60"
                    >
                      {t.settings.exportBtn}
                    </button>
                    <button
                      onClick={() => void handleImportBackup()}
                      disabled={!backupJson.trim() || isBusy("settings:import")}
                      className="rounded-md bg-orange-500 px-3 py-1.5 text-xs font-medium text-zinc-950 hover:bg-orange-400 disabled:opacity-40"
                    >
                      {t.settings.importBtn}
                    </button>
                  </div>
                </div>
                <textarea
                  value={backupJson}
                  onChange={(e) => setBackupJson(e.target.value)}
                  rows={5}
                  placeholder={t.settings.backupPlaceholder}
                  className="oxenv-scroll w-full rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-[11px] text-zinc-200 outline-none focus:border-orange-500/50"
                />
              </section>

              <section className="flex items-center justify-between rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-4">
                <div>
                  <div className="text-sm font-medium">
                    {t.settings.cacheTitle}
                  </div>
                  <div className="mt-1 text-xs text-zinc-500">
                    {t.settings.cacheDesc}
                  </div>
                </div>
                <button
                  onClick={() => void handleCleanCache()}
                  className="rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
                >
                  {t.settings.cleanCache}
                </button>
              </section>
            </div>
          )}
        </div>
      </main>
      </div>
    </div>
  );
}
