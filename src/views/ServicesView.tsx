import { useEffect, useMemo, useState } from "react";
import {
  CircleAlert,
  CircleStop,
  FileClock,
  LoaderCircle,
  MoreHorizontal,
  Play,
  Power,
  RefreshCw,
  RotateCw,
  Search,
  ServerCog,
  SlidersHorizontal
} from "lucide-react";
import { ConnectionCard } from "../components/ConnectionCard";
import { controlService, listServices, saveCredential } from "../lib/bridge";
import { errorMessage } from "../lib/utils";
import type { AuthRequest, ServerProfile, ServiceInfo, ServiceState } from "../types";

interface ServicesViewProps {
  server: ServerProfile;
  initialAuth: AuthRequest;
  onAuthChange: (auth: AuthRequest) => void;
  confirmDangerousActions: boolean;
  onNotify: (title: string, description?: string, tone?: "success" | "error" | "info") => void;
}

const stateLabel: Record<ServiceState, string> = {
  running: "Работает",
  stopped: "Остановлена",
  failed: "Ошибка",
  activating: "Запускается",
  unknown: "Неизвестно"
};

export function ServicesView({ server, initialAuth, onAuthChange, confirmDangerousActions, onNotify }: ServicesViewProps) {
  const [services, setServices] = useState<ServiceInfo[]>([]);
  const [auth, setAuth] = useState(initialAuth);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busyService, setBusyService] = useState("");
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [stateFilter, setStateFilter] = useState<"all" | ServiceState>("all");

  const load = async (nextAuth = auth) => {
    setLoading(true);
    setError("");
    try {
      setServices(await listServices(server, nextAuth));
      setReady(true);
    } catch (reason) {
      setError(errorMessage(reason));
      setReady(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setAuth(initialAuth);
    setReady(false);
    void load(initialAuth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [server.id]);

  const connect = async (nextAuth: AuthRequest, remember: boolean) => {
    setAuth(nextAuth);
    onAuthChange(nextAuth);
    if (remember) await saveCredential(server.id, nextAuth);
    await load(nextAuth);
  };

  const visible = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return services.filter((service) => (stateFilter === "all" || service.state === stateFilter) && (!normalized || `${service.name} ${service.description}`.toLowerCase().includes(normalized)));
  }, [query, services, stateFilter]);

  const execute = async (service: ServiceInfo, action: "start" | "stop" | "restart") => {
    if (confirmDangerousActions && (action === "stop" || action === "restart") && !window.confirm(`${action === "stop" ? "Остановить" : "Перезапустить"} ${service.name}?`)) return;
    setBusyService(service.name);
    try {
      const result = await controlService(server, auth, service.name, action);
      if (result.exitStatus !== 0) throw new Error(result.stderr || `systemctl завершился с кодом ${result.exitStatus}`);
      setServices((items) => items.map((item) => item.name === service.name ? { ...item, state: action === "stop" ? "stopped" : "running", subState: action === "stop" ? "dead" : "running" } : item));
      onNotify(action === "stop" ? "Служба остановлена" : action === "start" ? "Служба запущена" : "Служба перезапущена", service.name, "success");
    } catch (reason) {
      onNotify("Команда не выполнена", errorMessage(reason), "error");
    } finally {
      setBusyService("");
    }
  };

  const running = services.filter((service) => service.state === "running").length;
  const failed = services.filter((service) => service.state === "failed").length;

  return (
    <div className="page services-page">
      <section className="services-summary">
        <article className="card service-summary-main"><span className="service-summary-icon"><ServerCog size={24} /></span><div><span className="eyebrow">SYSTEMD</span><h2>{services.length} служб</h2><p>{running} активны · {failed} с ошибками</p></div><div className="service-donut" style={{ "--service-progress": `${services.length ? (running / services.length) * 360 : 0}deg` } as React.CSSProperties}><span>{running}</span></div></article>
        <article className="card service-mini-stat green"><Power size={19} /><div><span>Работают</span><strong>{running}</strong></div></article>
        <article className="card service-mini-stat red"><CircleAlert size={19} /><div><span>С ошибкой</span><strong>{failed}</strong></div></article>
        <article className="card service-mini-stat neutral"><CircleStop size={19} /><div><span>Остановлены</span><strong>{services.filter((service) => service.state === "stopped").length}</strong></div></article>
      </section>

      <section className="card services-card">
        <header className="services-tools"><label className="activity-search"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Найти службу" /></label><label className="select-control"><SlidersHorizontal size={16} /><select value={stateFilter} onChange={(event) => setStateFilter(event.target.value as "all" | ServiceState)}><option value="all">Все состояния</option><option value="running">Работают</option><option value="stopped">Остановлены</option><option value="failed">С ошибкой</option></select></label><button className="icon-button" onClick={() => load()}><RefreshCw className={loading ? "spin" : ""} size={17} /></button></header>
        {ready ? <div className="services-list"><div className="services-list-head"><span>Служба</span><span>Состояние</span><span>Автозапуск</span><span>Действия</span></div>{visible.map((service) => <article className="service-row" key={service.name}><div className="service-name"><span className={`service-state-icon state-${service.state}`}>{busyService === service.name ? <LoaderCircle className="spin" size={17} /> : <Power size={17} />}</span><div><strong>{service.name}</strong><span>{service.description}</span></div></div><span className={`service-state-badge state-${service.state}`}><i />{stateLabel[service.state]}<small>{service.subState}</small></span><span className={`enabled-badge${service.enabled ? " enabled" : ""}`}>{service.enabled ? "Включён" : "Выключен"}</span><div className="service-actions">{service.state === "running" ? <><button className="icon-button" disabled={Boolean(busyService)} onClick={() => execute(service, "restart")} title="Перезапустить"><RotateCw size={16} /></button><button className="icon-button danger-icon" disabled={Boolean(busyService)} onClick={() => execute(service, "stop")} title="Остановить"><CircleStop size={16} /></button></> : <button className="icon-button success-icon" disabled={Boolean(busyService)} onClick={() => execute(service, "start")} title="Запустить"><Play size={16} /></button>}<button className="icon-button" title="Журнал"><FileClock size={16} /></button><button className="icon-button ghost" title="Ещё"><MoreHorizontal size={16} /></button></div></article>)}{!visible.length && <div className="activity-empty"><ServerCog size={31} /><strong>Служб не найдено</strong></div>}</div> : <div className="services-connect"><ConnectionCard server={server} auth={auth} busy={loading} onConnect={connect} title="Получить список служб" description="Для управления используется systemctl через SSH. sudo запускается только без интерактивного запроса пароля." />{error && <p className="form-error">{error}</p>}</div>}
      </section>
      <div className="service-security-note"><CircleAlert size={16} /><span>Операции запускаются как <code>sudo -n systemctl</code>. Настройте точечные правила sudoers для разрешённых служб — не выдавайте приложению полный root-доступ.</span></div>
    </div>
  );
}
