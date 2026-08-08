import {
  ArrowDownRight,
  ArrowUpRight,
  CircleAlert,
  Clock3,
  Cpu,
  ExternalLink,
  HardDrive,
  MemoryStick,
  Plus,
  Server,
  ShieldCheck,
  ShieldX,
  WifiOff
} from "lucide-react";
import { Sparkline } from "../components/Sparkline";
import { StatusDot } from "../components/StatusDot";
import { formatBytes, formatPercent, formatRelativeTime, formatUptime, initials, maskIp } from "../lib/utils";
import type { ActivityEvent, ConnectionStatus, MetricsPoint, ServerMetrics, ServerProfile } from "../types";

interface FleetDashboardProps {
  servers: ServerProfile[];
  metrics: Record<string, ServerMetrics>;
  history: Record<string, MetricsPoint[]>;
  statuses: Record<string, ConnectionStatus>;
  activity: ActivityEvent[];
  maskIps: boolean;
  onSelectServer: (id: string) => void;
  onShowActivity: () => void;
  onAddServer: () => void;
}

export function FleetDashboard({ servers, metrics, history, statuses, activity, maskIps, onSelectServer, onShowActivity, onAddServer }: FleetDashboardProps) {
  const online = servers.filter((server) => statuses[server.id] === "online" || statuses[server.id] === "warning").length;
  const offline = servers.filter((server) => statuses[server.id] === "offline").length;
  const failures = activity.filter((event) => event.kind === "failure" || event.kind === "invalid-user").length;
  const updates = Object.values(metrics).reduce((sum, item) => sum + item.pendingUpdates, 0);
  const activeMetrics = servers.map((server) => metrics[server.id]).filter(Boolean);
  const averageCpu = activeMetrics.length ? activeMetrics.reduce((sum, item) => sum + item.cpuPercent, 0) / activeMetrics.length : 0;
  const totalMemory = activeMetrics.reduce((sum, item) => sum + item.memoryTotal, 0);
  const usedMemory = activeMetrics.reduce((sum, item) => sum + item.memoryUsed, 0);
  const latestTimestamp = activeMetrics.reduce((latest, item) => Math.max(latest, item.timestamp), 0);
  const averageSeries = Array.from({ length: 28 }, (_, index) => {
    const values = servers.map((server) => history[server.id]?.[index]?.cpu).filter((value): value is number => value !== undefined);
    return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
  });

  if (!servers.length) {
    return (
      <div className="page fleet-page fleet-empty-page">
        <section className="card fleet-empty-state">
          <span className="fleet-empty-icon"><Server size={30} /></span>
          <span className="eyebrow">НАЧАЛО РАБОТЫ</span>
          <h2>Добавьте первый сервер</h2>
          <p>Укажите адрес, пользователя и пароль, приватный ключ или SSH-agent. После подключения здесь появится общая сводка.</p>
          <button className="button primary" onClick={onAddServer}><Plus size={17} />Добавить сервер</button>
        </section>
      </div>
    );
  }

  return (
    <div className="page fleet-page">
      <section className="welcome-row">
        <div><span className="eyebrow live"><i />В РЕАЛЬНОМ ВРЕМЕНИ</span><h2>{offline ? "Есть серверы, требующие внимания." : online === servers.length ? "Все серверы на связи." : "Собираем состояние серверов…"}</h2><p>Единая сводка ресурсов, доступности и событий безопасности.</p></div>
        <div className="last-sync"><Clock3 size={16} /><span>{latestTimestamp ? "Обновлено " + formatRelativeTime(latestTimestamp) : "Ожидаем первый опрос"}</span></div>
      </section>

      <section className="summary-grid">
        <article className="summary-card green"><div className="summary-icon"><Server size={20} /></div><div><span>Доступны</span><strong>{online}<small> / {servers.length}</small></strong><em><ArrowUpRight size={13} /> {online === servers.length ? "все серверы доступны" : "проверка продолжается"}</em></div></article>
        <article className="summary-card blue"><div className="summary-icon"><Cpu size={20} /></div><div><span>Средний CPU</span><strong>{Math.round(averageCpu)}<small>%</small></strong><em><ArrowDownRight size={13} /> {activeMetrics.length ? "по доступным данным" : "данных пока нет"}</em></div></article>
        <article className="summary-card amber"><div className="summary-icon"><CircleAlert size={20} /></div><div><span>Требуют внимания</span><strong>{offline + Object.values(metrics).filter((item) => item.rebootRequired).length}</strong><em>{updates} обновлений доступно</em></div></article>
        <article className="summary-card red"><div className="summary-icon"><ShieldX size={20} /></div><div><span>Попытки входа</span><strong>{failures}</strong><em>за последние 24 часа</em></div></article>
      </section>

      <section className="dashboard-grid">
        <article className="card fleet-health-card">
          <header className="card-header"><div><span className="eyebrow">ИНФРАСТРУКТУРА</span><h3>Состояние серверов</h3></div><span className="health-score"><i /> {online} узла на связи</span></header>
          <div className="fleet-table">
            <div className="fleet-table-head"><span>Сервер</span><span>CPU</span><span>Память</span><span>Диск</span><span>Аптайм</span><span /></div>
            {servers.map((server) => {
              const item = metrics[server.id];
              const status = statuses[server.id] ?? "unknown";
              const memoryPercent = item?.memoryTotal ? (item.memoryUsed / item.memoryTotal) * 100 : 0;
              const diskPercent = item?.diskTotal ? (item.diskUsed / item.diskTotal) * 100 : 0;
              return (
                <button className="fleet-row" key={server.id} onClick={() => onSelectServer(server.id)}>
                  <span className="fleet-server"><span className="server-avatar" style={{ "--server-accent": server.accent } as React.CSSProperties}>{server.name[0]}</span><span><strong>{server.name}</strong><small>{server.host}</small></span><StatusDot status={status} /></span>
                  {status === "offline" ? <span className="offline-span"><WifiOff size={15} /> нет данных</span> : <>
                    <span className={item && item.cpuPercent > 70 ? "metric-hot" : ""}><b>{formatPercent(item?.cpuPercent ?? 0)}</b><i className="mini-bar"><i style={{ width: `${item?.cpuPercent ?? 0}%` }} /></i></span>
                    <span><b>{formatPercent(memoryPercent)}</b><small>{formatBytes(item?.memoryUsed ?? 0, 0)}</small></span>
                    <span><b>{formatPercent(diskPercent)}</b><small>{formatBytes(item?.diskUsed ?? 0, 0)}</small></span>
                    <span><b>{formatUptime(item?.uptimeSeconds ?? 0)}</b><small>{item?.osName.split(" ").slice(0, 2).join(" ")}</small></span>
                  </>}
                  <span className="row-open"><ExternalLink size={15} /></span>
                </button>
              );
            })}
          </div>
        </article>

        <article className="card resource-card">
          <header className="card-header"><div><span className="eyebrow">НАГРУЗКА ПАРКА</span><h3>Ресурсы</h3></div><span className="period-pill">30 минут</span></header>
          <div className="resource-hero"><div><strong>{Math.round(averageCpu)}%</strong><span>средняя загрузка CPU</span></div><div className="resource-legend"><span><i className="legend-green" />CPU</span></div></div>
          <div className="fleet-chart"><div className="chart-grid"><i /><i /><i /><i /></div><Sparkline values={averageSeries} color="var(--accent)" height={150} max={100} /></div>
          <div className="resource-bottom">
            <div><span><MemoryStick size={15} /> Память</span><strong>{formatBytes(usedMemory)} <small>из {formatBytes(totalMemory)}</small></strong><i className="progress"><i style={{ width: `${totalMemory ? (usedMemory / totalMemory) * 100 : 0}%` }} /></i></div>
            <div><span><HardDrive size={15} /> Обновления</span><strong>{updates} <small>пакетов</small></strong><em>{Object.values(metrics).filter((item) => item.rebootRequired).length ? "Нужна перезагрузка" : "Перезагрузка не нужна"}</em></div>
          </div>
        </article>
      </section>

      <section className="card access-card">
        <header className="card-header access-header"><div><span className="eyebrow live"><i />БЕЗОПАСНОСТЬ</span><h3>Последние подключения</h3></div><div className="access-header-meta"><span>{maskIps ? "IP-адреса скрыты" : "IP-адреса видимы"}</span><button className="text-button" onClick={onShowActivity}>Все события <ExternalLink size={14} /></button></div></header>
        <div className="access-list">
          {activity.slice(0, 6).map((event) => {
            const server = servers.find((item) => item.id === event.serverId);
            const failed = event.kind === "failure" || event.kind === "invalid-user" || event.kind === "blocked";
            return (
              <div className="access-row" key={event.id}>
                <span className={`access-avatar ${failed ? "danger" : "safe"}`}>{failed ? "!" : initials(event.user)}</span>
                <div className="access-main"><strong>{event.kind === "success" ? `Вход: ${event.user}` : event.message}</strong><span>{maskIps ? maskIp(event.sourceIp) : event.sourceIp ?? "локальное событие"} · {event.authMethod ?? "system"}</span></div>
                <button className="server-chip" onClick={() => onSelectServer(event.serverId)}>{server?.name ?? event.serverId}</button>
                <span className={`event-kind kind-${event.kind}`}>{event.kind === "success" ? <ShieldCheck size={14} /> : <ShieldX size={14} />}{event.kind === "success" ? "Разрешено" : event.kind === "blocked" ? "Заблокировано" : "Отказ"}</span>
                <time>{formatRelativeTime(event.timestamp)}</time>
              </div>
            );
          })}
          {!activity.length && <div className="activity-empty fleet-activity-empty"><ShieldCheck size={28} /><strong>Событий пока нет</strong><span>Откройте журнал доступа нужного сервера, чтобы загрузить реальные данные.</span></div>}
        </div>
      </section>
    </div>
  );
}
