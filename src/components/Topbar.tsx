import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Bell, CheckCheck, CheckCircle2, Info, Moon, Plus, RefreshCw, Sun, Trash2 } from "lucide-react";
import { formatRelativeTime } from "../lib/utils";
import type { NotificationRecord, ServerProfile, ThemeMode, ViewId } from "../types";

interface TopbarProps {
  view: ViewId;
  server?: ServerProfile;
  theme: ThemeMode;
  refreshing: boolean;
  onToggleTheme: () => void;
  onRefresh: () => void;
  onAddServer: () => void;
  notifications: NotificationRecord[];
  onMarkNotificationsRead: () => void;
  onClearNotifications: () => void;
}

const labels: Record<ViewId, { eyebrow: string; title: string }> = {
  fleet: { eyebrow: "ПАРК СЕРВЕРОВ", title: "Центр управления" },
  overview: { eyebrow: "СЕРВЕР", title: "Обзор системы" },
  terminal: { eyebrow: "SSH", title: "Терминал" },
  files: { eyebrow: "SFTP", title: "Файлы" },
  activity: { eyebrow: "БЕЗОПАСНОСТЬ", title: "События доступа" },
  services: { eyebrow: "SYSTEMD", title: "Службы" },
  settings: { eyebrow: "SERVERDECK", title: "Настройки" }
};

export function Topbar({
  view,
  server,
  theme,
  refreshing,
  onToggleTheme,
  onRefresh,
  onAddServer,
  notifications,
  onMarkNotificationsRead,
  onClearNotifications
}: TopbarProps) {
  const label = labels[view];
  const showServer = view !== "fleet" && view !== "settings" && server;
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const notificationHostRef = useRef<HTMLDivElement>(null);
  const unread = notifications.filter((item) => !item.read).length;

  useEffect(() => {
    if (!notificationsOpen) return;
    const close = (event: PointerEvent) => {
      if (!notificationHostRef.current?.contains(event.target as Node)) setNotificationsOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setNotificationsOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [notificationsOpen]);

  const toggleNotifications = () => {
    setNotificationsOpen((open) => {
      if (!open) onMarkNotificationsRead();
      return !open;
    });
  };

  return (
    <header className="topbar">
      <div className="page-title">
        <span className="eyebrow">{label.eyebrow}</span>
        <div><h1>{showServer ? server.name : label.title}</h1>{showServer && <span className="page-context">/ {label.title}</span>}</div>
      </div>
      <div className="topbar-actions">
        <button className="icon-button" onClick={onRefresh} disabled={refreshing} title="Обновить данные"><RefreshCw size={18} className={refreshing ? "spin" : ""} /></button>
        <div className="notification-host" ref={notificationHostRef}>
          <button
            className={`icon-button notification-button${notificationsOpen ? " active" : ""}`}
            title="Уведомления"
            aria-label={`Уведомления${unread ? `: ${unread} новых` : ""}`}
            aria-expanded={notificationsOpen}
            onClick={toggleNotifications}
          >
            <Bell size={18} />
            {unread > 0 && <i />}
          </button>
          {notificationsOpen && (
            <section className="notification-center card" aria-label="Центр уведомлений">
              <header>
                <div><span className="eyebrow">ЦЕНТР ДЕЙСТВИЙ</span><h3>Уведомления</h3></div>
                <div>
                  <button className="icon-button ghost" onClick={onMarkNotificationsRead} title="Отметить прочитанными"><CheckCheck size={16} /></button>
                  <button className="icon-button ghost danger-icon" onClick={onClearNotifications} title="Очистить"><Trash2 size={16} /></button>
                </div>
              </header>
              <div className="notification-list">
                {notifications.slice(0, 40).map((item) => {
                  const Icon = item.tone === "error" ? AlertTriangle : item.tone === "success" ? CheckCircle2 : Info;
                  return (
                    <article className={`notification-item tone-${item.tone}${item.read ? "" : " unread"}`} key={item.id}>
                      <span><Icon size={16} /></span>
                      <div><strong>{item.title}</strong>{item.description && <p>{item.description}</p>}<time>{formatRelativeTime(item.timestamp)}</time></div>
                    </article>
                  );
                })}
                {!notifications.length && <div className="notification-empty"><Bell size={25} /><strong>Новых событий нет</strong><span>Предупреждения и результаты операций появятся здесь.</span></div>}
              </div>
            </section>
          )}
        </div>
        <button className="icon-button" onClick={onToggleTheme} title="Сменить тему">{theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}</button>
        <button className="button primary topbar-add" onClick={onAddServer}><Plus size={17} />Добавить</button>
      </div>
    </header>
  );
}
