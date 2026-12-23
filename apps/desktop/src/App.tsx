import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { RefreshCw, X } from "lucide-react";
import { Sidebar, type Tab } from "./components/Sidebar";
import { Titlebar } from "./components/Titlebar";
import {
  loadInitialLocale,
  MESSAGES,
  SERVICE_DESCRIPTIONS_ZH,
  type Locale,
} from "./i18n";
import { api } from "./lib/api";
import {
  applyThemeMode,
  loadThemeMode,
  saveThemeMode,
  type ThemeMode,
} from "./lib/theme";
import { LogsTab } from "./tabs/LogsTab";
import { OverviewTab } from "./tabs/OverviewTab";
import { PortsTab } from "./tabs/PortsTab";
import { ProjectsTab } from "./tabs/ProjectsTab";
import { ServicesTab } from "./tabs/ServicesTab";
import {
  ServiceWorkspaceTab,
  type WorkspaceSubTab,
} from "./tabs/ServiceWorkspaceTab";
import { SettingsTab } from "./tabs/SettingsTab";
import { SitesTab } from "./tabs/SitesTab";
import { VersionsTab } from "./tabs/VersionsTab";
import type {
  AvailableRelease,
  DetectedService,
  HostSummary,
  InstalledVersion,
  InstallProgress,
  OxEnvSettings,
  PortStatus,
  ProjectRecord,
  ProxyEngine,
  ProxySyncResult,
  ResolvedEnv,
  ServiceCategory,
  SiteRecord,
  UpdateInfo,
  UserEnvSnapshot,
} from "./types";

export default function App() {
  const [tab, setTab] = useState<Tab>("overview");
  const [activeServiceId, setActiveServiceId] = useState<string | null>(null);
  const [workspaceSubTab, setWorkspaceSubTab] =
    useState<WorkspaceSubTab>("service");
  const [locale, setLocale] = useState<Locale>(loadInitialLocale);
  const [themeMode, setThemeMode] = useState<ThemeMode>(loadThemeMode);
  const [category, setCategory] = useState<ServiceCategory | "all">("all");
  const [showMissing, setShowMissing] = useState<boolean>(false);
  const [serviceQuery, setServiceQuery] = useState<string>("");
  const [backupJson, setBackupJson] = useState<string>("");
  const [autostartEnabled, setAutostartEnabled] = useState<boolean>(false);
  const [moduleOverrides, setModuleOverrides] = useState<
    Record<string, boolean>
  >(() => {
    try {
      const raw = window.localStorage.getItem("oxenv.module_prefs");
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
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
  const [updateProgress, setUpdateProgress] = useState<InstallProgress | null>(
    null
  );
  const [downloadedInstallerPath, setDownloadedInstallerPath] = useState<
    string | null
  >(null);
  const [checkingUpdate, setCheckingUpdate] = useState<boolean>(false);
  const [pgNeedsInit, setPgNeedsInit] = useState<boolean>(false);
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
        // Keep the banner visible until the invoke handler finishes refreshing UI state.
        setInstallProgress(progress);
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
    let unlisten: (() => void) | undefined;
    api
      .onUpdateProgress((progress) => {
        setUpdateProgress(progress.phase === "done" ? null : progress);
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
    if (tab === "settings" && api.isDesktop()) {
      api
        .getAutostartEnabled()
        .then(setAutostartEnabled)
        .catch(() => {});
    }
  }, [tab, activeServiceId]);

  useEffect(() => {
    if (tab !== "versions" && tab !== "workspace") return;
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
          if (svc.id === "postgres") setPgNeedsInit(false);
        }
        await refreshAll();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          svc.id === "postgres" &&
          /PostgreSQL data directory.*not initialized/i.test(msg)
        ) {
          setPgNeedsInit(true);
          setActiveServiceId("postgres");
          setWorkspaceSubTab("service");
          setTab("workspace");
          setError(t.services.pgInitRequiredToast);
        } else {
          setError(msg);
        }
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

  const handleUpgradeRelease = async (
    rel: AvailableRelease,
    removeOld: boolean
  ) => {
    if (installProgress !== null) return;
    setError(null);
    setNotice(null);
    const autoEnv = settings?.auto_write_env ?? true;
    setInstallProgress({
      service_id: rel.service_id,
      version: rel.version,
      phase: "downloading",
      downloaded_bytes: 0,
      total_bytes: null,
    });
    try {
      const rep = await api.upgradeVersion(
        rel.service_id,
        rel.version,
        autoEnv,
        removeOld
      );
      await refreshAll();
      setNotice(
        t.workspace.upgradeDoneNotice(
          rel.service_id,
          rep.installed.version,
          rep.removed_versions.length,
          rep.skipped_major_db
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setInstallProgress(null);
    }
  };

  const handleInstallRelease = async (rel: AvailableRelease) => {
    if (installProgress !== null) return;
    setError(null);
    setNotice(null);
    const autoEnv = settings?.auto_write_env ?? true;
    setInstallProgress({
      service_id: rel.service_id,
      version: rel.version,
      phase: "downloading",
      downloaded_bytes: 0,
      total_bytes: null,
    });
    try {
      await api.installVersion(rel.service_id, rel.version, autoEnv);
      await refreshAll();
      setNotice(
        autoEnv
          ? t.versions.installedWithEnvNotice(rel.service_id, rel.version)
          : t.versions.installedNotice(rel.service_id, rel.version)
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setInstallProgress(null);
    }
  };

  const handleBrewAction = async (
    serviceId: string,
    action: "install" | "upgrade",
    targetVersion: string | null
  ) => {
    if (installProgress !== null) return;
    setError(null);
    setNotice(null);
    setInstallProgress({
      service_id: serviceId,
      version: targetVersion ?? "brew",
      phase: "downloading",
      downloaded_bytes: 0,
      total_bytes: null,
    });
    try {
      const formula = await api.brewInstallOrUpgrade(
        serviceId,
        action,
        targetVersion
      );
      await refreshAll();
      setNotice(t.workspace.brewDoneNotice(serviceId, action, formula));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setInstallProgress(null);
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

  const handleInitPostgres = async (autoStart = false) => {
    if (isBusy("svc:postgres:initdb")) return;
    setError(null);
    setNotice(null);
    await runBusy("svc:postgres:initdb", async () => {
      try {
        const dir = await api.initPostgresDb();
        setPgNeedsInit(false);
        if (autoStart) {
          await api.startService("postgres");
          await refreshAll();
        }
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
        const msg = err instanceof Error ? err.message : String(err);
        setError(
          msg.includes("MKCERT_NOT_INSTALLED") ||
            msg.toLowerCase().includes("mkcert is not installed")
            ? t.sites.mkcertMissing
            : msg
        );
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
        const msg = err instanceof Error ? err.message : String(err);
        setError(
          msg.includes("MKCERT_NOT_INSTALLED") ? t.sites.mkcertMissing : msg
        );
      }
    });
  };

  const handleInstallMkcertAndTrust = async () => {
    if (isBusy("sites:install-mkcert")) return;
    setError(null);
    setNotice(null);
    await runBusy("sites:install-mkcert", async () => {
      try {
        let list = await api.listAvailableVersions("mkcert", true);
        if (list.length === 0) {
          list = await api.listAvailableVersions("mkcert", false);
        }
        const latest = list[0];
        if (!latest) {
          throw new Error("No downloadable mkcert release found.");
        }
        if (!latest.installed) {
          await api.installVersion("mkcert", latest.version, false);
        }
        await refreshAll();
        await api.installLocalCaElevated();
        setNotice(t.sites.caInstalledNotice);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setError(
          msg.includes("MKCERT_NOT_INSTALLED") ? t.sites.mkcertMissing : msg
        );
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

  const handleDownloadUpdate = async () => {
    const asset = updateInfo?.download_asset;
    if (!asset || isBusy("settings:update-download")) return;
    setError(null);
    setNotice(null);
    setDownloadedInstallerPath(null);
    await runBusy("settings:update-download", async () => {
      try {
        const savedPath = await api.downloadAndLaunchUpdate(asset, true);
        setDownloadedInstallerPath(savedPath);
        setNotice(t.settings.updateLaunchedNotice(savedPath));
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setUpdateProgress(null);
      }
    });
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

  const handleToggleAutostart = async (enabled: boolean) => {
    if (isBusy("settings:autostart")) return;
    setError(null);
    setNotice(null);
    await runBusy("settings:autostart", async () => {
      try {
        const next = await api.setAutostartEnabled(enabled);
        setAutostartEnabled(next);
        setNotice(
          next
            ? t.settings.autostartEnabledNotice
            : t.settings.autostartDisabledNotice
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  };

  const handleOpenWorkspace = useCallback(
    (serviceId: string, initialSubTab: WorkspaceSubTab = "service") => {
      setActiveServiceId(serviceId);
      setWorkspaceSubTab(initialSubTab);
      setTab("workspace");
    },
    []
  );

  const activeService = useMemo(
    () => services.find((s) => s.id === activeServiceId) ?? null,
    [services, activeServiceId]
  );

  const visibleModuleIds = useMemo(() => {
    const set = new Set<string>();
    for (const s of services) {
      const enabled =
        s.id in moduleOverrides
          ? moduleOverrides[s.id]
          : s.installed || s.status === "running";
      if (enabled) set.add(s.id);
    }
    return set;
  }, [services, moduleOverrides]);

  const handleToggleModuleVisible = useCallback((serviceId: string) => {
    setModuleOverrides((prev) => {
      const svc = services.find((s) => s.id === serviceId);
      const current =
        serviceId in prev
          ? prev[serviceId]
          : Boolean(svc && (svc.installed || svc.status === "running"));
      const next = { ...prev, [serviceId]: !current };
      window.localStorage.setItem("oxenv.module_prefs", JSON.stringify(next));
      return next;
    });
  }, [services]);

  const handleToggleCategoryVisible = useCallback(
    (cat: ServiceCategory, show: boolean) => {
      setModuleOverrides((prev) => {
        const next = { ...prev };
        for (const s of services) {
          if (s.category === cat) {
            next[s.id] = show;
          }
        }
        window.localStorage.setItem("oxenv.module_prefs", JSON.stringify(next));
        return next;
      });
    },
    [services]
  );

  const handleRefreshManifest = useCallback(async (): Promise<string[]> => {
    const list = await api.listSupportedReleaseServices(false);
    if (list.length > 0) {
      setSupportedReleaseServices(list);
      if (!list.includes(releaseService)) {
        setReleaseService(list[0]);
      }
    }
    return list;
  }, [releaseService]);

  const handleRefreshVersionsTab = useCallback(async () => {
    setError(null);
    setAvailableLoading(true);
    try {
      await handleRefreshManifest();
      const rows = await api.listAvailableVersions(
        releaseService,
        releaseService === "node" && ltsOnly,
        12,
        false
      );
      setAvailable(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setAvailableLoading(false);
    }
  }, [handleRefreshManifest, releaseService, ltsOnly]);

  useEffect(() => {
    saveThemeMode(themeMode);
    applyThemeMode(themeMode);
    if (themeMode !== "system") return;
    const mq = window.matchMedia?.("(prefers-color-scheme: light)");
    const listener = () => applyThemeMode("system");
    mq?.addEventListener?.("change", listener);
    return () => mq?.removeEventListener?.("change", listener);
  }, [themeMode]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const isDataIdeView = tab === "workspace" && workspaceSubTab === "data";
  const TOOLBOX_TABS: Tab[] = ["sites", "projects", "ports", "versions"];
  const isToolboxTab = TOOLBOX_TABS.includes(tab);

  return (
    <div
      className={`oxenv-shell flex h-screen flex-col overflow-hidden ${
        api.isDesktop() && !isMaximized
          ? "border border-[var(--ox-canvas-border)] ring-1 ring-inset ring-white/5"
          : ""
      }`}
    >
      {api.isDesktop() && (
        <Titlebar
          locale={locale}
          appVersion={updateInfo?.current_version ?? appVersion}
          runningCount={summary?.running_count ?? 0}
          isMaximized={isMaximized}
          loading={loading}
          isBusy={isBusy}
          onRefresh={() => void refreshAll()}
          onStartAll={() => void handleStartAll()}
          onStopAll={() => void handleStopAll()}
        />
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <Sidebar
          tab={tab}
          activeServiceId={activeServiceId}
          visibleModuleIds={visibleModuleIds}
          onSelectTab={setTab}
          onSelectService={handleOpenWorkspace}
          onToggleService={(svc) => void handleToggleService(svc)}
          isBusy={isBusy}
          services={services}
          locale={locale}
          isDesktop={api.isDesktop()}
        />

        <main className="oxenv-canvas flex flex-1 flex-col overflow-hidden rounded-tl-2xl border-l border-t">
          <header className="flex h-12 shrink-0 items-center justify-between gap-4 border-b border-[var(--ox-divider)] px-6">
            <div className="flex items-center gap-4">
              <h1 className="text-[15px] font-semibold tracking-tight text-zinc-100">
                {tab === "workspace"
                  ? (activeService?.name ?? t.nav.services)
                  : isToolboxTab
                    ? t.workspace.navToolbox
                    : t.nav[tab]}
              </h1>
              {tab === "overview" && (
                <span className="text-xs text-zinc-500">
                  {summary
                    ? `${summary.os} · ${summary.arch} · ${summary.cpu_count} CPUs`
                    : t.inspectingHost}
                </span>
              )}
              {isToolboxTab && (
                <div className="inline-flex items-center gap-0.5 rounded-lg border border-zinc-800/80 bg-zinc-950/70 p-0.5">
                  {TOOLBOX_TABS.map((item) => (
                    <button
                      key={item}
                      onClick={() => setTab(item)}
                      className={`rounded-md px-3 py-1 text-xs font-medium transition-all ${
                        tab === item
                          ? "bg-zinc-800 text-zinc-100 shadow-sm ring-1 ring-zinc-700/80"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {t.nav[item as keyof typeof t.nav]}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {!api.isDesktop() && (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setLocale((l) => (l === "en" ? "zh" : "en"))}
                  className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
                >
                  {locale === "en" ? "中文" : "EN"}
                </button>
                <button
                  onClick={() => void refreshAll()}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${loading ? "animate-spin" : ""}`}
                  />
                  {t.refresh}
                </button>
              </div>
            )}
          </header>

          <div
            className={
              isDataIdeView
                ? "flex min-h-0 flex-1 flex-col overflow-hidden px-5 py-3.5"
                : "oxenv-scroll flex-1 overflow-y-auto px-6 py-5"
            }
          >
            <div
              key={`${tab}:${activeServiceId ?? ""}`}
              className={`oxenv-page-enter ${isDataIdeView ? "flex min-h-0 flex-1 flex-col overflow-hidden" : ""}`}
            >
            {tab === "overview" && (
              <OverviewTab
                locale={locale}
                summary={summary}
                services={services}
                daemonServices={daemonServices}
                currentEnv={currentEnv}
                serviceDesc={serviceDesc}
                onOpenService={handleOpenWorkspace}
              />
            )}

            {tab === "workspace" && activeService && (
              <ServiceWorkspaceTab
                service={activeService}
                subTab={workspaceSubTab}
                onSelectSubTab={setWorkspaceSubTab}
                locale={locale}
                serviceDesc={serviceDesc}
                versions={versions}
                userEnv={userEnv}
                settings={settings}
                supportedReleaseServices={supportedReleaseServices}
                installProgress={installProgress}
                isBusy={isBusy}
                onToggleEnabled={(svc) => void handleToggleEnabled(svc)}
                onToggleService={(svc) => void handleToggleService(svc)}
                onRestartService={(svc) => void handleRestartService(svc)}
                onOpenConfigDir={(id) => void handleOpenConfigDir(id)}
                pgNeedsInit={pgNeedsInit}
                onInitPostgres={(autoStart) => void handleInitPostgres(autoStart)}
                onUninstallService={(svc) => void handleUninstallService(svc)}
                onOpenSystemApps={() => void handleOpenSystemApps()}
                onRevealPath={(p) => void handleRevealPath(p)}
                onUseVersion={(v) => void handleUseVersion(v)}
                onAddUserPath={(dir) => void handleAddUserPath(dir)}
                onUninstallVersion={(v) => void handleUninstallVersion(v)}
                onToggleAutoWriteEnv={(en) => void handleToggleAutoWriteEnv(en)}
                onInstallRelease={(rel) => void handleInstallRelease(rel)}
                onUpgradeRelease={(rel, rmOld) =>
                  void handleUpgradeRelease(rel, rmOld)
                }
                onBrewAction={(svcId, action, targetVer) =>
                  void handleBrewAction(svcId, action, targetVer)
                }
                onRefreshManifest={handleRefreshManifest}
                onCopyText={(txt) => void handleCopyText(txt)}
                onNotice={setNotice}
                onError={setError}
              />
            )}

            {tab === "services" && (
              <ServicesTab
                locale={locale}
                category={category}
                onSelectCategory={setCategory}
                serviceQuery={serviceQuery}
                onServiceQueryChange={setServiceQuery}
                showMissing={showMissing}
                onToggleShowMissing={setShowMissing}
                filteredServices={filteredServices}
                confirmUninstallServiceId={confirmUninstallServiceId}
                onConfirmUninstallServiceId={setConfirmUninstallServiceId}
                isBusy={isBusy}
                serviceDesc={serviceDesc}
                onStartAll={() => void handleStartAll()}
                onStopAll={() => void handleStopAll()}
                onToggleEnabled={(svc) => void handleToggleEnabled(svc)}
                onRestartService={(svc) => void handleRestartService(svc)}
                onToggleService={(svc) => void handleToggleService(svc)}
                onOpenConfigDir={(id) => void handleOpenConfigDir(id)}
                onInitPostgres={() => void handleInitPostgres(false)}
                onUninstallService={(svc) => void handleUninstallService(svc)}
                onOpenSystemApps={() => void handleOpenSystemApps()}
                onRevealPath={(p) => void handleRevealPath(p)}
              />
            )}

            {tab === "versions" && (
              <VersionsTab
                locale={locale}
                installProgress={installProgress}
                versions={versions}
                services={services}
                userEnv={userEnv}
                settings={settings}
                supportedReleaseServices={supportedReleaseServices}
                releaseService={releaseService}
                ltsOnly={ltsOnly}
                available={available}
                availableLoading={availableLoading}
                confirmUninstallVersionKey={confirmUninstallVersionKey}
                onConfirmUninstallVersionKey={setConfirmUninstallVersionKey}
                onUseVersion={(v) => void handleUseVersion(v)}
                onAddUserPath={(dir) => void handleAddUserPath(dir)}
                onUninstallVersion={(v) => void handleUninstallVersion(v)}
                onToggleAutoWriteEnv={(en) => void handleToggleAutoWriteEnv(en)}
                onSelectReleaseService={setReleaseService}
                onToggleLtsOnly={setLtsOnly}
                onInstallRelease={(rel) => void handleInstallRelease(rel)}
                onRefreshManifest={() => void handleRefreshVersionsTab()}
              />
            )}

            {tab === "sites" && (
              <SitesTab
                locale={locale}
                sites={sites}
                mkcertInstalled={
                  services.some((s) => s.id === "mkcert" && s.installed) ||
                  versions.some((v) => v.service_id === "mkcert")
                }
                siteDomain={siteDomain}
                siteUpstream={siteUpstream}
                siteEngine={siteEngine}
                siteTls={siteTls}
                syncResult={syncResult}
                proxyPreviewTab={proxyPreviewTab}
                hostsPreview={hostsPreview}
                isBusy={isBusy}
                onSiteDomainChange={setSiteDomain}
                onSiteUpstreamChange={setSiteUpstream}
                onSiteEngineChange={setSiteEngine}
                onSiteTlsChange={setSiteTls}
                onProxyPreviewTabChange={setProxyPreviewTab}
                onAddSite={(e) => void handleAddSite(e)}
                onTrustCa={() => void handleTrustCa()}
                onInstallMkcertAndTrust={() =>
                  void handleInstallMkcertAndTrust()
                }
                onWriteHosts={() => void handleWriteHosts()}
                onSyncProxy={() => void handleSyncProxy()}
                onOpenExternalUrl={(url) => void api.openExternalUrl(url)}
                onIssueCert={(site) => void handleIssueCert(site)}
                onToggleSite={(site) => void handleToggleSite(site)}
                onRemoveSite={(site) => void handleRemoveSite(site)}
                onCopyText={(txt) => void handleCopyText(txt)}
              />
            )}

            {tab === "projects" && (
              <ProjectsTab
                locale={locale}
                projects={projects}
                projectPath={projectPath}
                projectName={projectName}
                onProjectPathChange={setProjectPath}
                onProjectNameChange={setProjectName}
                onInitProject={(e) => void handleInitProject(e)}
                onPickProjectDir={() => void handlePickProjectDir()}
                onProjectUp={(p) => void handleProjectUp(p)}
                onProjectDown={(p) => void handleProjectDown(p)}
                onRemoveProject={(p) => void handleRemoveProject(p)}
              />
            )}

            {tab === "ports" && (
              <PortsTab
                locale={locale}
                ports={ports}
                portQuery={portQuery}
                confirmKillPid={confirmKillPid}
                isBusy={isBusy}
                onPortQueryChange={setPortQuery}
                onConfirmKillPid={setConfirmKillPid}
                onKillPortPid={(pid) => void handleKillPortPid(pid)}
              />
            )}

            {tab === "logs" && (
              <LogsTab
                locale={locale}
                daemonServices={daemonServices}
                selectedLogSvc={selectedLogSvc}
                liveLogs={liveLogs}
                logs={logs}
                confirmClearLogs={confirmClearLogs}
                onSelectLogSvc={setSelectedLogSvc}
                onToggleLiveLogs={setLiveLogs}
                onCopyLogs={() => void handleCopyText(logs.join("\n"))}
                onOpenLogsDir={() => void api.openLogsDir()}
                onClearLogs={() => void handleClearLogs()}
              />
            )}

            {tab === "settings" && (
              <SettingsTab
                locale={locale}
                onSetLocale={setLocale}
                themeMode={themeMode}
                onSetThemeMode={setThemeMode}
                services={services}
                visibleModuleIds={visibleModuleIds}
                onToggleModuleVisible={handleToggleModuleVisible}
                onToggleCategoryVisible={handleToggleCategoryVisible}
                settings={settings}
                summary={summary}
                appVersion={appVersion}
                autostartEnabled={autostartEnabled}
                onToggleAutostart={(en) => void handleToggleAutostart(en)}
                manifestInput={manifestInput}
                onManifestInputChange={setManifestInput}
                onSaveManifestUrl={(e) => void handleSaveManifestUrl(e)}
                onToggleAutoWriteEnv={(en) => void handleToggleAutoWriteEnv(en)}
                userEnv={userEnv}
                envKeyInput={envKeyInput}
                envValInput={envValInput}
                envPathInput={envPathInput}
                onEnvKeyChange={setEnvKeyInput}
                onEnvValChange={setEnvValInput}
                onEnvPathChange={setEnvPathInput}
                onSaveUserEnv={(e) => void handleSaveUserEnv(e)}
                onRemoveUserEnv={(k) => void handleRemoveUserEnv(k)}
                onAddUserPath={(dir) => void handleAddUserPath(dir)}
                onRemoveUserPath={(dir) => void handleRemoveUserPath(dir)}
                updateInfo={updateInfo}
                updateProgress={updateProgress}
                downloadedInstallerPath={downloadedInstallerPath}
                checkingUpdate={checkingUpdate}
                onCheckUpdate={() => void handleCheckUpdate()}
                onDownloadUpdate={() => void handleDownloadUpdate()}
                onRevealPath={(p) => void handleRevealPath(p)}
                onOpenExternalUrl={(url) => void api.openExternalUrl(url)}
                backupJson={backupJson}
                onBackupJsonChange={setBackupJson}
                onExportBackup={() => void handleExportBackup()}
                onImportBackup={() => void handleImportBackup()}
                onCleanCache={() => void handleCleanCache()}
                isBusy={isBusy}
              />
            )}
            </div>
          </div>

          {/* Non-blocking bottom-right floating Toast notifications (zero layout shift) */}
          {(error || notice) && (
            <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex max-w-md flex-col gap-2">
              {error && (
                <div className="pointer-events-auto flex items-start justify-between gap-3 rounded-lg border border-red-500/35 bg-[var(--ox-surface)] px-3.5 py-2.5 text-xs text-red-300 shadow-xl ring-1 ring-red-500/15 backdrop-blur">
                  <span className="break-words">{error}</span>
                  <button
                    onClick={() => setError(null)}
                    aria-label={t.dismissError}
                    className="shrink-0 rounded p-0.5 text-red-300 hover:bg-red-500/15"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              {notice && (
                <div className="pointer-events-auto flex items-start justify-between gap-3 rounded-lg border border-emerald-500/35 bg-[var(--ox-surface)] px-3.5 py-2.5 text-xs text-emerald-300 shadow-xl ring-1 ring-emerald-500/15 backdrop-blur">
                  <span className="break-words">{notice}</span>
                  <button
                    onClick={() => setNotice(null)}
                    aria-label={t.dismissNotice}
                    className="shrink-0 rounded p-0.5 text-emerald-300 hover:bg-emerald-500/15"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
