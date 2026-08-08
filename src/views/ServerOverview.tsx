import {
  Activity,
  ArrowDown,
  ArrowUp,
  Box,
  CheckCircle2,
  CircleAlert,
  Clock3,
  Cpu,
  Files,
  HardDrive,
  MemoryStick,
  Network,
  RefreshCw,
  ServerCog,
  TerminalSquare
} from "lucide-react";
import { RingGauge } from "../components/RingGauge";
import { Sparkline } from "../components/Sparkline";
import { StatusDot } from "../components/StatusDot";
import { formatBytes, formatPercent, formatRate, formatUptime, hostLabel } from "../lib/utils";
import type { ConnectionStatus, MetricsPoint, ServerMetrics, ServerProfile, ViewId } from "../types";

interface ServerOverviewProps {
  server: ServerProfile;
  status: ConnectionStatus;
  metrics?: ServerMetrics;
  history: MetricsPoint[];
  onNavigate: (view: ViewId) => void;
  onRefresh: () => void;
}

export function ServerOverview({ server, status, metrics, history, onNavigate, onRefresh }: ServerOverviewProps) {
  if (!metrics || status === "offline") {
    return (
      <div className="page centered-state">
        <div className="empty-orbit"><span /><span /><ServerCog size={35} /></div>
        <span className="eyebrow">СЕРВЕР НЕДОСТУПЕН</span>
        <h2>Нет свежих данных от {server.name}</h2>
        <p>Проверьте адрес, SSH-порт и способ аутентификации, затем повторите запрос.</p>
        <button className="button primary" onClick={onRefresh}><RefreshCw size={17} />Повторить</button>
      </div>
    );
  }

  const memoryPercent = (metrics.memoryUsed / metrics.memoryTotal) * 100;
  const diskPercent = (metrics.diskUsed / metrics.diskTotal) * 100;
  return (
    <div className="page server-overview-page">
      <section className="server-identity-card card">
        <div className="server-identity-left"><span className="server-avatar large" style={{ "--server-accent": server.accent } as React.CSSProperties}>{server.name[0]}</span><div><div className="identity-title"><h2>{metrics.hostname}</h2><span className="online-pill"><StatusDot status={status} pulse /> {status === "warning" ? "Есть предупреждения" : "Работает"}</span></div><p>{hostLabel(server)} · {metrics.osName}</p><div className="tag-row">{server.tags.map((tag) => <span key={tag}>{tag}</span>)}<span>{metrics.architecture}</span><span>kernel {metrics.kernel}</span></div></div></div>
        <div className="uptime-block"><Clock3 size={18} /><div><span>Аптайм</span><strong>{formatUptime(metrics.uptimeSeconds)}</strong></div></div>
      </section>

      <section className="metric-grid">
        <article className="card metric-card"><div className="metric-top"><span className="metric-icon green"><Cpu size={19} /></span><span>Процессор</span><em>{metrics.cpuCores} ядер</em></div><div className="metric-body"><RingGauge value={metrics.cpuPercent} size={82} label="CPU" /><div><strong>{formatPercent(metrics.cpuPercent)}</strong><span>load: {metrics.load1.toFixed(2)} · {metrics.load5.toFixed(2)} · {metrics.load15.toFixed(2)}</span></div></div><Sparkline values={history.map((item) => item.cpu)} color="var(--accent)" height={45} max={100} /></article>
        <article className="card metric-card"><div className="metric-top"><span className="metric-icon blue"><MemoryStick size={19} /></span><span>Память</span><em>{formatBytes(metrics.memoryTotal, 0)}</em></div><div className="metric-body"><RingGauge value={memoryPercent} size={82} color="var(--blue)" label="RAM" /><div><strong>{formatBytes(metrics.memoryUsed)}</strong><span>swap: {formatBytes(metrics.swapUsed)} из {formatBytes(metrics.swapTotal)}</span></div></div><Sparkline values={history.map((item) => item.memory)} color="var(--blue)" height={45} max={100} /></article>
        <article className="card metric-card"><div className="metric-top"><span className="metric-icon amber"><HardDrive size={19} /></span><span>Диск /</span><em>{formatBytes(metrics.diskTotal, 0)}</em></div><div className="metric-body"><RingGauge value={diskPercent} size={82} color="var(--amber)" label="SSD" /><div><strong>{formatBytes(metrics.diskUsed)}</strong><span>свободно {formatBytes(metrics.diskTotal - metrics.diskUsed)}</span></div></div><div className="disk-bar"><i style={{ width: `${diskPercent}%` }} /></div></article>
        <article className="card metric-card network-metric"><div className="metric-top"><span className="metric-icon purple"><Network size={19} /></span><span>Сеть</span><em>сейчас</em></div><div className="network-values"><div><ArrowDown size={17} /><span>Приём</span><strong>{formatRate(metrics.networkRx)}</strong></div><div><ArrowUp size={17} /><span>Отдача</span><strong>{formatRate(metrics.networkTx)}</strong></div></div><Sparkline values={history.map((item) => item.network)} color="var(--purple)" height={45} /></article>
      </section>

      <section className="overview-lower-grid">
        <article className="card performance-card">
          <header className="card-header"><div><span className="eyebrow">ПОСЛЕДНИЕ 30 МИНУТ</span><h3>Производительность</h3></div><div className="multi-legend"><span><i className="legend-green" />CPU</span><span><i className="legend-blue" />RAM</span></div></header>
          <div className="performance-chart"><div className="chart-labels"><span>100%</span><span>75%</span><span>50%</span><span>25%</span><span>0%</span></div><div className="chart-grid"><i /><i /><i /><i /><i /></div><Sparkline values={history.map((item) => item.cpu)} color="var(--accent)" height={190} max={100} /><Sparkline values={history.map((item) => item.memory)} color="var(--blue)" height={190} max={100} /></div>
        </article>

        <aside className="overview-side-stack">
          <article className={`card maintenance-card${metrics.rebootRequired ? " warning" : ""}`}>
            <header><span className={`metric-icon ${metrics.rebootRequired ? "amber" : "green"}`}>{metrics.rebootRequired ? <CircleAlert size={19} /> : <CheckCircle2 size={19} />}</span><div><span>Состояние системы</span><strong>{metrics.rebootRequired ? "Нужна перезагрузка" : "Всё в порядке"}</strong></div></header>
            <div className="maintenance-row"><span>Обновления пакетов</span><b>{metrics.pendingUpdates}</b></div>
            <div className="maintenance-row"><span>Процессы</span><b>{metrics.processCount}</b></div>
          </article>
          <article className="card quick-actions-card"><span className="eyebrow">БЫСТРЫЕ ДЕЙСТВИЯ</span><div className="quick-action-grid"><button onClick={() => onNavigate("terminal")}><TerminalSquare size={19} /><span>Терминал</span></button><button onClick={() => onNavigate("files")}><Files size={19} /><span>Файлы</span></button><button onClick={() => onNavigate("services")}><ServerCog size={19} /><span>Службы</span></button><button onClick={() => onNavigate("activity")}><Activity size={19} /><span>Доступы</span></button></div></article>
        </aside>
      </section>

      <section className="system-facts card"><div><Box size={17} /><span>ОС</span><strong>{metrics.osName}</strong></div><div><Cpu size={17} /><span>Архитектура</span><strong>{metrics.architecture}</strong></div><div><HardDrive size={17} /><span>Ядро</span><strong>{metrics.kernel}</strong></div><div><Activity size={17} /><span>Процессы</span><strong>{metrics.processCount}</strong></div></section>
    </div>
  );
}
