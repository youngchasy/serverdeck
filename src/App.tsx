import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AddServerModal } from "./components/AddServerModal";
import { ExternalEditPrompt } from "./components/ExternalEditPrompt";
import { Sidebar } from "./components/Sidebar";
import { ToastStack } from "./components/ToastStack";
import { Topbar } from "./components/Topbar";
import { ViewErrorBoundary } from "./components/ViewErrorBoundary";
import { defaultSettings } from "./data/defaults";
import {
  chooseApplicationPath,
  cleanupLocalEdit,
  collectMetrics,
  getLocalEditStamp,
  openLocalEdit,
  prepareExternalEdit,
  saveCredential,
  setInterfaceScale,
  uploadRemoteFile
} from "./lib/bridge";
import { usePersistedState } from "./lib/usePersistedState";
import { errorMessage, uniqueId } from "./lib/utils";
import type {
  ActivityEvent,
  AppSettings,
  AuthRequest,
  ConnectionStatus,
  ExternalEditSession,
  MetricsPoint,
  LocalEditFile,
  NotificationRecord,
  ServerMetrics,
  ServerProfile,
  ThemeMode,
  ToastMessage,
  ViewId
} from "./types";
import { FleetDashboard } from "./views/FleetDashboard";
import { ServerOverview } from "./views/ServerOverview";

const ActivityView = lazy(() => import("./views/ActivityView").then((module) => ({ default: module.ActivityView })));
const FilesView = lazy(() => import("./views/FilesView").then((module) => ({ default: module.FilesView })));
const ServicesView = lazy(() => import("./views/ServicesView").then((module) => ({ default: module.ServicesView })));
const SettingsView = lazy(() => import("./views/SettingsView").then((module) => ({ default: module.SettingsView })));
const TerminalView = lazy(() => import("./views/TerminalView").then((module) => ({ default: module.TerminalView })));

function initialStatuses(servers: ServerProfile[]): Record<string, ConnectionStatus> {
  return Object.fromEntries(servers.map((server) => [server.id, "unknown"]));
}

function initialHistory(servers: ServerProfile[]): Record<string, MetricsPoint[]> {
  return Object.fromEntries(servers.map((server) => [server.id, []]));
}

function readLegacyServers(): ServerProfile[] {
  try {
    const stored = localStorage.getItem("serverdeck.servers.v1");
    if (!stored) return [];
    const parsed = JSON.parse(stored) as Array<ServerProfile & { demo?: boolean }>;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((server) => server && !server.demo && !server.id.startsWith("demo-"));
  } catch {
    return [];
  }
}

function readLegacySettings(): AppSettings {
  try {
    const stored = localStorage.getItem("serverdeck.settings.v2") ?? localStorage.getItem("serverdeck.settings.v1");
    return stored ? { ...defaultSettings, ...(JSON.parse(stored) as Partial<AppSettings>) } : defaultSettings;
  } catch {
    return defaultSettings;
  }
}

function clampScale(value: number): number {
  return Math.min(150, Math.max(75, Math.round(value / 5) * 5));
}

function isQuietTime(settings: AppSettings, now = new Date()): boolean {
  if (!settings.quietHoursEnabled) return false;
  const toMinutes = (value: string) => {
    const [hours, minutes] = value.split(":").map(Number);
    return (Number.isFinite(hours) ? hours : 0) * 60 + (Number.isFinite(minutes) ? minutes : 0);
  };
  const current = now.getHours() * 60 + now.getMinutes();
  const start = toMinutes(settings.quietHoursStart);
  const end = toMinutes(settings.quietHoursEnd);
  return start === end || (start < end ? current >= start && current < end : current >= start || current < end);
}

export default function App() {
  const [servers, setServers] = usePersistedState<ServerProfile[]>("serverdeck.servers.v2", readLegacyServers());
  const [settings, setSettings] = usePersistedState<AppSettings>("serverdeck.settings.v3", readLegacySettings());
  const [selectedServerId, setSelectedServerId] = usePersistedState<string>("serverdeck.selectedServer.v2", servers[0]?.id ?? "");
  const [view, setView] = useState<ViewId>("fleet");
  const [metrics, setMetrics] = useState<Record<string, ServerMetrics>>({});
  const [history, setHistory] = useState<Record<string, MetricsPoint[]>>(() => initialHistory(servers));
  const [statuses, setStatuses] = useState<Record<string, ConnectionStatus>>(() => initialStatuses(servers));
  const [activity, setActivity] = useState<ActivityEvent[]>([]);
  const [authByServer, setAuthByServer] = useState<Record<string, AuthRequest>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [addServerOpen, setAddServerOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [notifications, setNotifications] = usePersistedState<NotificationRecord[]>("serverdeck.notifications.v1", []);
  const activeAlertKeysRef = useRef<Set<string>>(new Set());
  const externalEditCheckRef = useRef(false);
  const [externalEdits, setExternalEdits] = useState<ExternalEditSession[]>([]);
  const [pendingExternalSave, setPendingExternalSave] = useState<{ sessionId: string; stamp: LocalEditFile } | null>(null);
  const [externalSaveBusy, setExternalSaveBusy] = useState(false);

  const selectedServer = useMemo(
    () => servers.find((server) => server.id === selectedServerId) ?? servers[0],
    [selectedServerId, servers]
  );

  const notify = useCallback((title: string, description?: string, tone: ToastMessage["tone"] = "info") => {
    const id = uniqueId("notification");
    setNotifications((items) => [{ id, title, description, tone, timestamp: Date.now(), read: false }, ...items].slice(0, 200));
    if ((!settings.notificationsEnabled && tone !== "error") || (tone !== "error" && isQuietTime(settings))) return;
    setToasts((items) => [...items.slice(-3), { id, title, description, tone }]);
    window.setTimeout(() => setToasts((items) => items.filter((item) => item.id !== id)), 4600);
  }, [setNotifications, settings]);

  const updateAlert = useCallback((
    key: string,
    active: boolean,
    title: string,
    description: string
  ) => {
    const activeKeys = activeAlertKeysRef.current;
    if (active && !activeKeys.has(key)) {
      activeKeys.add(key);
      notify(title, description, "error");
    } else if (!active && activeKeys.delete(key)) {
      notify("Показатель восстановлен", description, "success");
    }
  }, [notify]);

  const authFor = useCallback((server: ServerProfile): AuthRequest => authByServer[server.id] ?? {
    method: server.authMethod,
    privateKeyPath: server.privateKeyPath
  }, [authByServer]);

  const setServerAuth = useCallback((serverId: string, auth: AuthRequest) => {
    setAuthByServer((current) => ({ ...current, [serverId]: auth }));
  }, []);

  const refreshTargets = useCallback(async (
    targets: ServerProfile[],
    quiet = false,
    authOverrides: Record<string, AuthRequest | undefined> = {}
  ) => {
    if (!targets.length) return;
    if (!quiet) setRefreshing(true);
    setStatuses((current) => ({
      ...current,
      ...Object.fromEntries(targets.map((server) => [server.id, "connecting" as const]))
    }));
    const results = await Promise.allSettled(targets.map(async (server) => ({
      server,
      result: await collectMetrics(server, authOverrides[server.id] ?? authFor(server))
    })));
    for (const settled of results) {
      if (settled.status === "fulfilled") {
        const { server, result } = settled.value;
        setMetrics((current) => ({ ...current, [server.id]: result }));
        setHistory((current) => {
          const points = current[server.id] ?? [];
          const memory = result.memoryTotal ? (result.memoryUsed / result.memoryTotal) * 100 : 0;
          const next: MetricsPoint = {
            timestamp: result.timestamp,
            cpu: result.cpuPercent,
            memory,
            load: result.load1,
            network: result.networkRx + result.networkTx
          };
          return { ...current, [server.id]: [...points.slice(-27), next] };
        });
        const memoryPercent = result.memoryTotal ? (result.memoryUsed / result.memoryTotal) * 100 : 0;
        const diskPercent = result.diskTotal ? (result.diskUsed / result.diskTotal) * 100 : 0;
        const warning = result.rebootRequired
          || result.cpuPercent >= settings.alertCpuPercent
          || memoryPercent >= settings.alertMemoryPercent
          || diskPercent >= settings.alertDiskPercent;
        setStatuses((current) => ({
          ...current,
          [server.id]: warning ? "warning" : "online"
        }));
        updateAlert(`${server.id}:offline`, false, "", `${server.name} снова доступен`);
        updateAlert(`${server.id}:cpu`, result.cpuPercent >= settings.alertCpuPercent, `Высокая загрузка CPU: ${server.name}`, `${result.cpuPercent.toFixed(0)}% · порог ${settings.alertCpuPercent}%`);
        updateAlert(`${server.id}:memory`, memoryPercent >= settings.alertMemoryPercent, `Заканчивается память: ${server.name}`, `${memoryPercent.toFixed(0)}% RAM · порог ${settings.alertMemoryPercent}%`);
        updateAlert(`${server.id}:disk`, diskPercent >= settings.alertDiskPercent, `Заканчивается место: ${server.name}`, `${diskPercent.toFixed(0)}% диска занято · порог ${settings.alertDiskPercent}%`);
        updateAlert(`${server.id}:reboot`, result.rebootRequired, `Нужна перезагрузка: ${server.name}`, "Система сообщает о необходимости перезагрузки после обновлений");
      } else {
        const index = results.indexOf(settled);
        const server = targets[index];
        if (server) {
          setStatuses((current) => ({ ...current, [server.id]: "offline" }));
          updateAlert(`${server.id}:offline`, true, `Сервер недоступен: ${server.name}`, errorMessage(settled.reason));
        }
        if (!quiet && targets.length === 1) {
          notify("Не удалось обновить сервер", errorMessage(settled.reason), "error");
        }
      }
    }
    if (!quiet) setRefreshing(false);
  }, [authFor, notify, settings.alertCpuPercent, settings.alertDiskPercent, settings.alertMemoryPercent, updateAlert]);

  const refresh = useCallback(async (serverIds?: string[], quiet = false) => {
    const targets = servers.filter((server) => !serverIds || serverIds.includes(server.id));
    await refreshTargets(targets, quiet);
  }, [refreshTargets, servers]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const resolved = settings.theme === "system" ? (media.matches ? "dark" : "light") : settings.theme;
      document.documentElement.dataset.theme = resolved;
      document.documentElement.style.colorScheme = resolved;
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [settings.theme]);

  useEffect(() => {
    void setInterfaceScale(settings.interfaceScale).catch(() => {
      document.documentElement.style.setProperty("zoom", String(settings.interfaceScale / 100));
    });
  }, [settings.interfaceScale]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      if (!["+", "=", "-", "0"].includes(event.key)) return;
      event.preventDefault();
      setSettings((current) => {
        const currentScale = current.interfaceScale ?? defaultSettings.interfaceScale;
        const nextScale = event.key === "0"
          ? 100
          : clampScale(currentScale + (event.key === "-" ? -5 : 5));
        return { ...defaultSettings, ...current, interfaceScale: nextScale };
      });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setSettings]);

  useEffect(() => {
    const interval = window.setInterval(() => void refresh(undefined, true), settings.pollingSeconds * 1000);
    return () => window.clearInterval(interval);
  }, [refresh, settings.pollingSeconds]);

  useEffect(() => {
    if (!selectedServerId && servers[0]) setSelectedServerId(servers[0].id);
  }, [selectedServerId, servers, setSelectedServerId]);

  const addServer = async (server: ServerProfile, auth?: AuthRequest, remember = false) => {
    setServers((items) => [...items, server]);
    setSelectedServerId(server.id);
    setStatuses((current) => ({ ...current, [server.id]: "unknown" }));
    setHistory((current) => ({ ...current, [server.id]: [] }));
    if (auth) {
      setServerAuth(server.id, auth);
      if (remember && auth.method !== "agent") {
        try {
          await saveCredential(server.id, auth);
        } catch (reason) {
          notify("Сервер добавлен, но секрет не сохранён", errorMessage(reason), "error");
        }
      }
    }
    setView("overview");
    notify("Сервер добавлен", server.username + "@" + server.host, "success");
    void refreshTargets([server], true, { [server.id]: auth });
  };

  const removeServer = (id: string) => {
    setServers((items) => items.filter((server) => server.id !== id));
    setStatuses((current) => { const next = { ...current }; delete next[id]; return next; });
    setMetrics((current) => { const next = { ...current }; delete next[id]; return next; });
    setHistory((current) => { const next = { ...current }; delete next[id]; return next; });
    setAuthByServer((current) => { const next = { ...current }; delete next[id]; return next; });
    setActivity((current) => current.filter((event) => event.serverId !== id));
    if (selectedServerId === id) {
      const fallback = servers.find((server) => server.id !== id);
      setSelectedServerId(fallback?.id ?? "");
      setView(fallback ? "overview" : "fleet");
    }
  };

  const updateServerActivity = useCallback((serverId: string, events: ActivityEvent[]) => {
    setActivity((current) => [
      ...events,
      ...current.filter((event) => event.serverId !== serverId)
    ].sort((a, b) => b.timestamp - a.timestamp).slice(0, 250));
  }, []);

  const selectServer = (id: string) => {
    setSelectedServerId(id);
    if (view === "fleet" || view === "settings") setView("overview");
  };

  const navigate = (nextView: ViewId) => {
    if (!selectedServer && nextView !== "fleet" && nextView !== "settings") return;
    setView(nextView);
  };

  const toggleTheme = () => {
    const resolvedDark = document.documentElement.dataset.theme === "dark";
    setSettings({ ...settings, theme: resolvedDark ? "light" : "dark" });
  };

  const currentAuth = selectedServer ? authFor(selectedServer) : undefined;

  const openExternalEdit = useCallback(async (
    server: ServerProfile,
    auth: AuthRequest,
    remotePath: string,
    fileName: string,
    chooseApplication: boolean
  ) => {
    try {
      const existing = externalEdits.find((item) => item.serverId === server.id && item.remotePath === remotePath);
      let applicationPath: string | undefined;
      if (chooseApplication) {
        applicationPath = await chooseApplicationPath() ?? undefined;
        if (!applicationPath) return;
      }
      if (existing) {
        await openLocalEdit(existing.localPath, applicationPath);
        if (existing.state === "error") {
          setExternalEdits((items) => items.map((item) => item.id === existing.id ? { ...item, state: "watching", error: undefined } : item));
        }
        notify("Файл открыт повторно", fileName, "info");
        return;
      }
      const local = await prepareExternalEdit(server, auth, remotePath);
      try {
        await openLocalEdit(local.localPath, applicationPath);
      } catch (reason) {
        await cleanupLocalEdit(local.localPath).catch(() => undefined);
        throw reason;
      }
      setExternalEdits((items) => [...items, {
        ...local,
        id: uniqueId("external-edit"),
        serverId: server.id,
        remotePath,
        fileName,
        state: "watching"
      }]);
      notify("Открыта локальная копия", "После изменения ServerDeck предложит отправить файл обратно.", "success");
    } catch (reason) {
      notify("Не удалось открыть файл", errorMessage(reason), "error");
    }
  }, [externalEdits, notify]);

  const closeExternalEdit = useCallback(async (id: string) => {
    const session = externalEdits.find((item) => item.id === id);
    if (!session) return;
    if (pendingExternalSave?.sessionId === id || session.state === "saving") {
      notify("Сначала завершите сохранение", "Ответьте на открытый запрос синхронизации файла.", "info");
      return;
    }
    if (!window.confirm(`Закрыть отслеживание ${session.fileName} и удалить временную копию?`)) return;
    try {
      await cleanupLocalEdit(session.localPath);
      setExternalEdits((items) => items.filter((item) => item.id !== id));
      notify("Отслеживание закрыто", session.fileName, "info");
    } catch (reason) {
      notify("Не удалось удалить временную копию", errorMessage(reason), "error");
    }
  }, [externalEdits, notify, pendingExternalSave]);

  useEffect(() => {
    if (!externalEdits.length) return;
    const timer = window.setInterval(async () => {
      if (externalEditCheckRef.current) return;
      externalEditCheckRef.current = true;
      try {
        if (pendingExternalSave) return;
        const sessions = externalEdits.filter((item) => item.state === "watching");
        for (const session of sessions) {
          try {
            const current = await getLocalEditStamp(session.localPath);
            if (current.modifiedAt === session.modifiedAt && current.size === session.size) continue;
            setExternalEdits((items) => items.map((item) => item.id === session.id ? { ...item, state: "prompting" } : item));
            setPendingExternalSave({ sessionId: session.id, stamp: current });
            break;
          } catch (reason) {
            const message = errorMessage(reason);
            setExternalEdits((items) => items.map((item) => item.id === session.id ? { ...item, state: "error", error: message } : item));
            notify("Ошибка синхронизации файла", `${session.fileName}: ${message}`, "error");
          }
        }
      } finally {
        externalEditCheckRef.current = false;
      }
    }, 1400);
    return () => window.clearInterval(timer);
  }, [externalEdits, notify, pendingExternalSave]);

  const resolveExternalSave = useCallback(async (save: boolean) => {
    if (!pendingExternalSave || externalSaveBusy) return;
    const session = externalEdits.find((item) => item.id === pendingExternalSave.sessionId);
    if (!session) {
      setPendingExternalSave(null);
      return;
    }
    if (!save) {
      setExternalEdits((items) => items.map((item) => item.id === session.id ? { ...item, ...pendingExternalSave.stamp, state: "watching", error: undefined } : item));
      setPendingExternalSave(null);
      notify("Изменение не отправлено", `Локальная копия ${session.fileName} продолжает отслеживаться.`, "info");
      return;
    }
    setExternalSaveBusy(true);
    setExternalEdits((items) => items.map((item) => item.id === session.id ? { ...item, state: "saving" } : item));
    try {
      const server = servers.find((item) => item.id === session.serverId);
      if (!server) throw new Error("Профиль сервера удалён");
      await uploadRemoteFile(server, authFor(server), session.localPath, session.remotePath);
      const savedStamp = await getLocalEditStamp(session.localPath);
      setExternalEdits((items) => items.map((item) => item.id === session.id ? { ...item, ...savedStamp, state: "watching", error: undefined } : item));
      setPendingExternalSave(null);
      notify("Файл сохранён на сервер", session.remotePath, "success");
    } catch (reason) {
      const message = errorMessage(reason);
      setExternalEdits((items) => items.map((item) => item.id === session.id ? { ...item, state: "error", error: message } : item));
      setPendingExternalSave(null);
      notify("Ошибка синхронизации файла", `${session.fileName}: ${message}`, "error");
    } finally {
      setExternalSaveBusy(false);
    }
  }, [authFor, externalEdits, externalSaveBusy, notify, pendingExternalSave, servers]);

  let content: React.ReactNode;
  if (view === "settings") {
    content = (
      <SettingsView
        settings={settings}
        servers={servers}
        onSettingsChange={setSettings}
        onRemoveServer={removeServer}
        onNotify={notify}
      />
    );
  } else if (view === "fleet" || !selectedServer) {
    content = (
      <FleetDashboard
        servers={servers}
        metrics={metrics}
        history={history}
        statuses={statuses}
        activity={activity}
        maskIps={settings.maskIpAddresses}
        onSelectServer={selectServer}
        onShowActivity={() => { if (selectedServer) setView("activity"); }}
        onAddServer={() => setAddServerOpen(true)}
      />
    );
  } else if (view === "overview") {
    content = (
      <ServerOverview
        server={selectedServer}
        status={statuses[selectedServer.id] ?? "unknown"}
        metrics={metrics[selectedServer.id]}
        history={history[selectedServer.id] ?? []}
        onNavigate={navigate}
        onRefresh={() => refresh([selectedServer.id])}
      />
    );
  } else if (view === "terminal" && currentAuth) {
    content = (
      <TerminalView
        server={selectedServer}
        theme={(document.documentElement.dataset.theme as ThemeMode) || settings.theme}
        fontSize={settings.terminalFontSize}
        initialAuth={currentAuth}
        onAuthChange={(auth) => setServerAuth(selectedServer.id, auth)}
        onNotify={notify}
      />
    );
  } else if (view === "files" && currentAuth) {
    content = (
      <FilesView
        server={selectedServer}
        initialAuth={currentAuth}
        onAuthChange={(auth) => setServerAuth(selectedServer.id, auth)}
        confirmDangerousActions={settings.confirmDangerousActions}
        onNotify={notify}
        externalEdits={externalEdits.filter((item) => item.serverId === selectedServer.id)}
        onOpenExternal={(entry, openAs) => openExternalEdit(selectedServer, currentAuth, entry.path, entry.name, openAs)}
        onCloseExternal={closeExternalEdit}
      />
    );
  } else if (view === "activity" && currentAuth) {
    content = (
      <ActivityView
        server={selectedServer}
        initialAuth={currentAuth}
        maskIps={settings.maskIpAddresses}
        onMaskIpsChange={(value) => setSettings({ ...settings, maskIpAddresses: value })}
        onAuthChange={(auth) => setServerAuth(selectedServer.id, auth)}
        onEventsChange={(events) => updateServerActivity(selectedServer.id, events)}
        onNotify={notify}
      />
    );
  } else if (view === "services" && currentAuth) {
    content = (
      <ServicesView
        server={selectedServer}
        initialAuth={currentAuth}
        onAuthChange={(auth) => setServerAuth(selectedServer.id, auth)}
        confirmDangerousActions={settings.confirmDangerousActions}
        onNotify={notify}
      />
    );
  } else {
    content = null;
  }

  return (
    <div className="app-shell">
      <Sidebar
        servers={servers}
        selectedServerId={selectedServer?.id ?? ""}
        currentView={view}
        statuses={statuses}
        compact={settings.compactSidebar}
        onCompactChange={(value) => setSettings({ ...settings, compactSidebar: value })}
        onSelectServer={selectServer}
        onNavigate={navigate}
        onAddServer={() => setAddServerOpen(true)}
      />
      <div className="workspace">
        <Topbar
          view={view}
          server={selectedServer}
          theme={settings.theme}
          refreshing={refreshing}
          onToggleTheme={toggleTheme}
          onRefresh={() => void refresh(view === "fleet" || !selectedServer ? undefined : [selectedServer.id])}
          onAddServer={() => setAddServerOpen(true)}
          notifications={notifications}
          onMarkNotificationsRead={() => setNotifications((items) => items.map((item) => item.read ? item : { ...item, read: true }))}
          onClearNotifications={() => setNotifications([])}
        />
        <main className="workspace-scroll">
          <ViewErrorBoundary
            resetKey={`${view}:${selectedServer?.id ?? "none"}`}
            onRecover={() => setView(selectedServer ? "overview" : "fleet")}
          >
            <Suspense fallback={<div className="view-loading"><span /><strong>Загружаем раздел…</strong></div>}>
              {content}
            </Suspense>
          </ViewErrorBoundary>
        </main>
      </div>
      <AddServerModal open={addServerOpen} onClose={() => setAddServerOpen(false)} onSave={addServer} />
      <ExternalEditPrompt
        open={Boolean(pendingExternalSave)}
        fileName={externalEdits.find((item) => item.id === pendingExternalSave?.sessionId)?.fileName ?? "файл"}
        remotePath={externalEdits.find((item) => item.id === pendingExternalSave?.sessionId)?.remotePath ?? ""}
        busy={externalSaveBusy}
        onDecision={(save) => void resolveExternalSave(save)}
      />
      <ToastStack messages={toasts} onDismiss={(id) => setToasts((items) => items.filter((item) => item.id !== id))} />
    </div>
  );
}
