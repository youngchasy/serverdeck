import { useEffect, useMemo, useState } from "react";
import {
  Ban,
  CheckCircle2,
  Clock3,
  Copy,
  Download,
  Eye,
  EyeOff,
  Filter,
  KeyRound,
  LoaderCircle,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  TerminalSquare,
  UserX
} from "lucide-react";
import { ConnectionCard } from "../components/ConnectionCard";
import { collectActivity, saveCredential } from "../lib/bridge";
import { errorMessage, formatDateTime, initials, maskIp } from "../lib/utils";
import type { ActivityEvent, ActivityKind, AuthRequest, ServerProfile } from "../types";

interface ActivityViewProps {
  server: ServerProfile;
  initialAuth: AuthRequest;
  maskIps: boolean;
  onMaskIpsChange: (value: boolean) => void;
  onAuthChange: (auth: AuthRequest) => void;
  onEventsChange: (events: ActivityEvent[]) => void;
  onNotify: (title: string, description?: string, tone?: "success" | "error" | "info") => void;
}

const kindLabel: Record<ActivityKind, string> = {
  success: "Успешный вход",
  failure: "Ошибка входа",
  "invalid-user": "Неизвестный пользователь",
  sudo: "Команда sudo",
  blocked: "Заблокировано"
};

function EventIcon({ kind }: { kind: ActivityKind }) {
  if (kind === "success") return <ShieldCheck size={18} />;
  if (kind === "blocked") return <Ban size={18} />;
  if (kind === "invalid-user") return <UserX size={18} />;
  if (kind === "sudo") return <TerminalSquare size={18} />;
  return <ShieldX size={18} />;
}

export function ActivityView({ server, initialAuth, maskIps, onMaskIpsChange, onAuthChange, onEventsChange, onNotify }: ActivityViewProps) {
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [auth, setAuth] = useState(initialAuth);
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<"all" | ActivityKind>("all");
  const [hours, setHours] = useState(24);

  const load = async (nextAuth = auth) => {
    setLoading(true);
    setError("");
    try {
      const result = await collectActivity(server, nextAuth, hours);
      setEvents(result);
      onEventsChange(result);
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
    setEvents([]);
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

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return events.filter((event) => {
      if (kind !== "all" && event.kind !== kind) return false;
      return !normalized || `${event.user} ${event.sourceIp ?? ""} ${event.message}`.toLowerCase().includes(normalized);
    });
  }, [events, kind, query]);

  const success = events.filter((event) => event.kind === "success").length;
  const failed = events.filter((event) => event.kind === "failure" || event.kind === "invalid-user").length;
  const blocked = events.filter((event) => event.kind === "blocked").length;
  const uniqueIps = new Set(events.map((event) => event.sourceIp).filter(Boolean)).size;

  const copyCsv = async () => {
    const header = "timestamp,kind,user,source_ip,message";
    const rows = filtered.map((event) => [new Date(event.timestamp).toISOString(), event.kind, event.user, event.sourceIp ?? "", event.message].map((item) => `"${String(item).replaceAll('"', '""')}"`).join(","));
    await navigator.clipboard.writeText([header, ...rows].join("\n"));
    onNotify("CSV скопирован", `${rows.length} событий помещено в буфер обмена`, "success");
  };

  return (
    <div className="page activity-page">
      <section className="activity-hero card">
        <div><span className="eyebrow live"><i />ЖУРНАЛ SSH В РЕАЛЬНОМ ВРЕМЕНИ</span><h2>Кто подключался к серверу</h2><p>Успешные входы, ошибки аутентификации, неизвестные пользователи и блокировки.</p></div>
        <button className={`privacy-toggle${maskIps ? " active" : ""}`} onClick={() => onMaskIpsChange(!maskIps)}>{maskIps ? <EyeOff size={17} /> : <Eye size={17} />}<span><strong>{maskIps ? "IP скрыты" : "IP видимы"}</strong><small>только в интерфейсе</small></span><i /></button>
      </section>

      <section className="activity-summary-grid">
        <article className="activity-stat safe"><span><CheckCircle2 size={19} /></span><div><small>Успешные входы</small><strong>{success}</strong></div></article>
        <article className="activity-stat danger"><span><ShieldAlert size={19} /></span><div><small>Ошибки входа</small><strong>{failed}</strong></div></article>
        <article className="activity-stat amber"><span><Ban size={19} /></span><div><small>Заблокировано</small><strong>{blocked}</strong></div></article>
        <article className="activity-stat blue"><span><KeyRound size={19} /></span><div><small>Уникальные адреса</small><strong>{uniqueIps}</strong></div></article>
      </section>

      <section className="card activity-log-card">
        <header className="activity-tools">
          <label className="activity-search"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Пользователь, IP или сообщение" /></label>
          <label className="select-control"><Filter size={16} /><select value={kind} onChange={(event) => setKind(event.target.value as "all" | ActivityKind)}><option value="all">Все события</option><option value="success">Успешные</option><option value="failure">Ошибки</option><option value="invalid-user">Неизвестные пользователи</option><option value="blocked">Блокировки</option><option value="sudo">sudo</option></select></label>
          <label className="select-control"><Clock3 size={16} /><select value={hours} onChange={(event) => setHours(Number(event.target.value))}><option value={1}>Последний час</option><option value={24}>24 часа</option><option value={168}>7 дней</option></select></label>
          <button className="icon-button" onClick={() => load()} title="Обновить"><RefreshCw className={loading ? "spin" : ""} size={17} /></button>
          <button className="button secondary" onClick={copyCsv}><Download size={16} />Экспорт CSV</button>
        </header>

        {ready ? (
          <div className="activity-list">
            {filtered.map((event) => (
              <article className={`activity-row event-${event.kind}`} key={event.id}>
                <span className="activity-avatar">{event.kind === "success" ? initials(event.user) : <EventIcon kind={event.kind} />}</span>
                <div className="activity-user"><strong>{event.user || "неизвестно"}</strong><span>{kindLabel[event.kind]}</span></div>
                <div className="activity-source"><span>{maskIps ? maskIp(event.sourceIp) : event.sourceIp ?? "локально"}</span>{event.port && <small>порт {event.port}</small>}</div>
                <div className="activity-message"><span>{event.message}</span>{event.authMethod && <small>{event.authMethod}</small>}</div>
                <span className={`event-badge badge-${event.kind}`}><EventIcon kind={event.kind} />{event.kind === "success" ? "Разрешено" : event.kind === "blocked" ? "Заблокировано" : event.kind === "sudo" ? "Команда" : "Отказ"}</span>
                <time>{formatDateTime(event.timestamp)}</time>
                <button className="icon-button ghost" title="Скопировать IP" onClick={() => event.sourceIp && navigator.clipboard.writeText(event.sourceIp)}><Copy size={15} /></button>
              </article>
            ))}
            {!filtered.length && <div className="activity-empty"><ShieldCheck size={32} /><strong>Событий не найдено</strong><span>Измените фильтр или период.</span></div>}
          </div>
        ) : (
          <div className="activity-connect"><ConnectionCard server={server} auth={auth} busy={loading} onConnect={connect} title="Прочитать журнал доступа" description="ServerDeck запросит journalctl для ssh/sshd и не сохранит исходный журнал локально." />{error && <p className="form-error">{error}</p>}</div>
        )}
        {loading && ready && <div className="inline-loading"><LoaderCircle className="spin" size={16} />Обновляем журнал…</div>}
      </section>
      <p className="privacy-footnote">ServerDeck показывает данные напрямую из системного журнала сервера. Маскирование IP влияет только на отображение; экспорт содержит исходные адреса.</p>
    </div>
  );
}
