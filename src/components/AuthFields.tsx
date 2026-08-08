import { KeyRound, LockKeyhole, ShieldCheck } from "lucide-react";
import type { AuthRequest, ServerProfile } from "../types";

interface AuthFieldsProps {
  server: ServerProfile;
  value: AuthRequest;
  onChange: (value: AuthRequest) => void;
  remember: boolean;
  onRememberChange: (value: boolean) => void;
  compact?: boolean;
}

export function AuthFields({ server, value, onChange, remember, onRememberChange, compact = false }: AuthFieldsProps) {
  return (
    <div className={`auth-fields${compact ? " compact" : ""}`}>
      <div className="auth-method-note">
        {value.method === "agent" ? <ShieldCheck size={18} /> : value.method === "key" ? <KeyRound size={18} /> : <LockKeyhole size={18} />}
        <span>
          {value.method === "agent" && "Будет использован системный SSH-agent"}
          {value.method === "key" && "Приватный ключ читается только нативной частью приложения"}
          {value.method === "password" && "Пароль передаётся только локальному SSH-клиенту"}
        </span>
      </div>
      {value.method === "password" && (
        <label className="field">
          <span>Пароль для {server.username}</span>
          <input
            type="password"
            autoComplete="current-password"
            value={value.password ?? ""}
            onChange={(event) => onChange({ ...value, password: event.target.value })}
            placeholder="Можно оставить пустым, если он уже сохранён"
          />
        </label>
      )}
      {value.method === "key" && (
        <>
          <label className="field">
            <span>Путь к приватному ключу</span>
            <input
              value={value.privateKeyPath ?? server.privateKeyPath ?? ""}
              onChange={(event) => onChange({ ...value, privateKeyPath: event.target.value })}
              placeholder="/Users/me/.ssh/id_ed25519"
            />
          </label>
          <label className="field">
            <span>Passphrase (если есть)</span>
            <input
              type="password"
              value={value.passphrase ?? ""}
              onChange={(event) => onChange({ ...value, passphrase: event.target.value })}
              placeholder="Необязательно"
            />
          </label>
        </>
      )}
      {value.method !== "agent" && (
        <label className="check-row">
          <input type="checkbox" checked={remember} onChange={(event) => onRememberChange(event.target.checked)} />
          <span>Сохранить в системном хранилище секретов</span>
        </label>
      )}
    </div>
  );
}
