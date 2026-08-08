import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ChevronDown,
  Files,
  Gauge,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  ServerCog,
  Settings,
  TerminalSquare
} from "lucide-react";
import { hostLabel } from "../lib/utils";
import type { ConnectionStatus, ServerProfile, ViewId } from "../types";
import { StatusDot } from "./StatusDot";

interface SidebarProps {
  servers: ServerProfile[];
  selectedServerId: string;
  currentView: ViewId;
  statuses: Record<string, ConnectionStatus>;
  compact: boolean;
  onCompactChange: (value: boolean) => void;
  onSelectServer: (id: string) => void;
  onNavigate: (view: ViewId) => void;
  onAddServer: () => void;
}

const serverViews: Array<{ id: ViewId; label: string; icon: typeof Gauge }> = [
  { id: "overview", label: "Обзор", icon: Gauge },
  { id: "terminal", label: "SSH-терминал", icon: TerminalSquare },
  { id: "files", label: "SFTP-файлы", icon: Files },
  { id: "activity", label: "События доступа", icon: Activity },
  { id: "services", label: "Службы", icon: ServerCog }
];

export function Sidebar({
  servers,
  selectedServerId,
  currentView,
  statuses,
  compact,
  onCompactChange,
  onSelectServer,
  onNavigate,
  onAddServer
}: SidebarProps) {
  const [filter, setFilter] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const filtered = useMemo(() => {
    const query = filter.trim().toLowerCase();
    return query ? servers.filter((server) => `${server.name} ${server.host} ${server.group}`.toLowerCase().includes(query)) : servers;
  }, [filter, servers]);
  const groups = useMemo(() => {
    const result = new Map<string, ServerProfile[]>();
    for (const server of filtered) result.set(server.group, [...(result.get(server.group) ?? []), server]);
    return [...result.entries()];
  }, [filtered]);
  const selectedServer = servers.find((server) => server.id === selectedServerId);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (compact) onCompactChange(false);
        window.setTimeout(() => searchRef.current?.focus(), 0);
      } else if (event.key === "Escape" && document.activeElement === searchRef.current) {
        setFilter("");
        searchRef.current?.blur();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [compact, onCompactChange]);

  const toggleGroup = (group: string) => {
    setCollapsedGroups((current) => {
      const next = new Set(current);
      if (next.has(group)) next.delete(group); else next.add(group);
      return next;
    });
  };

  return (
    <aside className={`sidebar${compact ? " compact" : ""}`}>
      <div className="brand">
        <div className="brand-mark"><span /><span /><span /></div>
        {!compact && <div><strong>ServerDeck</strong><small>control center</small></div>}
        <button className="icon-button ghost sidebar-toggle" onClick={() => onCompactChange(!compact)} aria-label="Свернуть меню">
          {compact ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
      </div>

      <nav className="primary-nav">
        <button className={currentView === "fleet" ? "active" : ""} onClick={() => onNavigate("fleet")} title="Все серверы">
          <LayoutDashboard size={19} /><span>Все серверы</span><kbd>{servers.length}</kbd>
        </button>
      </nav>

      {!compact && (
        <label className="sidebar-search">
          <Search size={16} />
          <input ref={searchRef} value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Найти сервер" />
          <kbd>Ctrl K</kbd>
        </label>
      )}

      <div className="server-tree">
        {groups.map(([group, items]) => {
          const collapsed = collapsedGroups.has(group);
          return (
            <section className="server-group" key={group}>
              {!compact && <button className="group-heading" onClick={() => toggleGroup(group)}><ChevronDown size={14} className={collapsed ? "collapsed" : ""} /><span>{group}</span><b>{items.length}</b></button>}
              {!collapsed && items.map((server) => {
                const selected = server.id === selectedServerId;
                return (
                  <div className={`server-tree-item${selected ? " selected" : ""}`} key={server.id}>
                    <button className="server-row" onClick={() => onSelectServer(server.id)} title={`${server.name}\n${hostLabel(server)}`}>
                      <span className="server-avatar" style={{ "--server-accent": server.accent } as React.CSSProperties}>{server.name.slice(0, 1).toUpperCase()}</span>
                      <span className="server-copy"><strong>{server.name}</strong><small>{server.host}</small></span>
                      <StatusDot status={statuses[server.id] ?? "unknown"} pulse={statuses[server.id] === "online"} />
                    </button>
                    {selected && !compact && (
                      <div className="server-subnav">
                        {serverViews.map((item) => {
                          const Icon = item.icon;
                          return <button key={item.id} className={currentView === item.id ? "active" : ""} onClick={() => onNavigate(item.id)}><Icon size={16} /><span>{item.label}</span></button>;
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          );
        })}
      </div>

      <div className="sidebar-bottom">
        <button className="add-server-button" onClick={onAddServer}><Plus size={17} /><span>Добавить сервер</span></button>
        <button className={currentView === "settings" ? "active" : ""} onClick={() => onNavigate("settings")} title="Настройки"><Settings size={18} /><span>Настройки</span></button>
        {selectedServer && !compact && <div className="connection-mini"><StatusDot status={statuses[selectedServer.id] ?? "unknown"} /><span>{statuses[selectedServer.id] === "online" ? "Мониторинг активен" : "Ожидает подключения"}</span></div>}
      </div>
    </aside>
  );
}
