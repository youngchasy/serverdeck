import { useState } from "react";
import { LoaderCircle, PlugZap } from "lucide-react";
import type { AuthRequest, ServerProfile } from "../types";
import { AuthFields } from "./AuthFields";

interface ConnectionCardProps {
  server: ServerProfile;
  auth: AuthRequest;
  busy?: boolean;
  title?: string;
  description?: string;
  onConnect: (auth: AuthRequest, remember: boolean) => void | Promise<void>;
}

export function ConnectionCard({ server, auth: initialAuth, busy = false, title = "Подключиться к серверу", description, onConnect }: ConnectionCardProps) {
  const [auth, setAuth] = useState(initialAuth);
  const [remember, setRemember] = useState(false);
  return (
    <div className="connection-card">
      <div className="connection-illustration"><span /><PlugZap size={29} /></div>
      <div className="connection-copy"><span className="eyebrow">ЗАЩИЩЁННОЕ ПОДКЛЮЧЕНИЕ</span><h2>{title}</h2><p>{description ?? `Откройте SSH-сессию с ${server.username}@${server.host}.`}</p></div>
      <AuthFields server={server} value={auth} onChange={setAuth} remember={remember} onRememberChange={setRemember} compact />
      <button className="button primary connect-button" disabled={busy} onClick={() => onConnect(auth, remember)}>{busy ? <LoaderCircle className="spin" size={18} /> : <PlugZap size={18} />}{busy ? "Подключаемся…" : "Подключиться"}</button>
    </div>
  );
}
