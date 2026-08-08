import { useEffect, useMemo, useState } from "react";
import { Check, Eye, EyeOff, KeyRound, LoaderCircle, LockKeyhole, Server, ShieldAlert, X } from "lucide-react";
import { probeHost } from "../lib/bridge";
import { errorMessage, uniqueId } from "../lib/utils";
import type { AuthRequest, HostProbe, ServerProfile } from "../types";

interface AddServerModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (server: ServerProfile, auth?: AuthRequest, remember?: boolean) => Promise<void> | void;
}

const accents = ["#70d99b", "#8ca8ff", "#f1bd68", "#c99cff", "#f18888", "#5fd0d4"];

export function AddServerModal({ open, onClose, onSave }: AddServerModalProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState("");
  const [group, setGroup] = useState("Production");
  const [host, setHost] = useState("");
  const [port, setPort] = useState(22);
  const [username, setUsername] = useState("root");
  const [method, setMethod] = useState<AuthRequest["method"]>("password");
  const [password, setPassword] = useState("");
  const [privateKeyPath, setPrivateKeyPath] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [accent, setAccent] = useState(accents[0]);
  const [probe, setProbe] = useState<HostProbe | null>(null);
  const [trustFingerprint, setTrustFingerprint] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState("");

  const validConnection = useMemo(() => host.trim().length > 0 && username.trim().length > 0 && port > 0 && port < 65536, [host, port, username]);
  const validAuth = useMemo(
    () => method === "agent" || (method === "password" ? password.length > 0 : privateKeyPath.trim().length > 0),
    [method, password, privateKeyPath]
  );

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setName("");
    setGroup("Production");
    setHost("");
    setPort(22);
    setUsername("root");
    setMethod("password");
    setPassword("");
    setPrivateKeyPath("");
    setPassphrase("");
    setRemember(true);
    setShowPassword(false);
    setShowPassphrase(false);
    setAccent(accents[0]);
    setProbe(null);
    setTrustFingerprint(false);
    setError("");
  }, [open]);

  if (!open) return null;

  const draft = (): ServerProfile => ({
    id: uniqueId("server"),
    name: name.trim() || host.trim(),
    group: group.trim() || "Без группы",
    host: host.trim(),
    port,
    username: username.trim(),
    authMethod: method,
    privateKeyPath: privateKeyPath.trim() || undefined,
    fingerprint: probe && trustFingerprint ? probe.fingerprint : undefined,
    accent,
    tags: [],
    favorite: false
  });

  const test = async () => {
    if (!validConnection) return;
    setTesting(true);
    setError("");
    try {
      const result = await probeHost(draft());
      setProbe(result);
      setTrustFingerprint(true);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setTesting(false);
    }
  };

  const submit = async () => {
    if (!validConnection || !validAuth) return;
    const auth: AuthRequest = {
      method,
      password: method === "password" ? password || undefined : undefined,
      privateKeyPath: method === "key" ? privateKeyPath.trim() || undefined : undefined,
      passphrase: method === "key" ? passphrase || undefined : undefined
    };
    await onSave(draft(), auth, method !== "agent" && remember);
    onClose();
  };

  const selectMethod = (nextMethod: AuthRequest["method"]) => {
    setMethod(nextMethod);
    setRemember(nextMethod !== "agent");
  };

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal add-server-modal" role="dialog" aria-modal="true" aria-label="Добавить сервер">
        <header className="modal-header">
          <div className="modal-title-wrap">
            <span className="modal-icon"><Server size={21} /></span>
            <div><span className="eyebrow">НОВОЕ ПОДКЛЮЧЕНИЕ</span><h2>Добавить сервер</h2></div>
          </div>
          <button className="icon-button ghost" onClick={onClose} aria-label="Закрыть"><X size={19} /></button>
        </header>

        <div className="stepper">
          <button type="button" className={step === 1 ? "active" : "done"} onClick={() => setStep(1)}><span>{step === 2 ? <Check size={13} /> : "1"}</span> Сервер</button>
          <i />
          <button type="button" className={step === 2 ? "active" : ""} disabled={!validConnection} onClick={() => setStep(2)}><span>2</span> Авторизация</button>
        </div>

        <div className="modal-body">
          {step === 1 ? (
            <div className="form-grid two-columns">
              <label className="field wide"><span>Название</span><input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="Например, Production API" /></label>
              <label className="field"><span>Группа</span><input value={group} onChange={(event) => setGroup(event.target.value)} placeholder="Production" /></label>
              <label className="field"><span>Пользователь</span><input value={username} onChange={(event) => setUsername(event.target.value)} placeholder="root" /></label>
              <label className="field host-field"><span>Адрес сервера</span><input value={host} onChange={(event) => { setHost(event.target.value); setProbe(null); }} placeholder="192.168.1.20 или host.example.com" /></label>
              <label className="field port-field"><span>Порт</span><input type="number" min={1} max={65535} value={port} onChange={(event) => setPort(Number(event.target.value))} /></label>
              <div className="field wide"><span>Цвет сервера</span><div className="accent-picker">{accents.map((item) => <button key={item} type="button" className={accent === item ? "selected" : ""} style={{ background: item }} onClick={() => setAccent(item)} aria-label={item}>{accent === item && <Check size={14} />}</button>)}</div></div>
            </div>
          ) : (
            <div className="access-step">
              <div className="credential-intro">
                <LockKeyhole size={20} />
                <div>
                  <strong>Учётные данные для {username.trim() || "пользователя"}</strong>
                  <span>Выберите способ входа. Пароль root и пароль другой учётной записи вводятся одинаково — имя задаётся на первом шаге.</span>
                </div>
              </div>
              <div className="segmented auth-segmented">
                <button type="button" className={method === "password" ? "active" : ""} onClick={() => selectMethod("password")}>Пароль</button>
                <button type="button" className={method === "key" ? "active" : ""} onClick={() => selectMethod("key")}>Приватный ключ</button>
                <button type="button" className={method === "agent" ? "active" : ""} onClick={() => selectMethod("agent")}>SSH-agent</button>
              </div>
              {method === "key" && (
                <div className="form-grid">
                  <label className="field">
                    <span>Путь к приватному ключу</span>
                    <input value={privateKeyPath} onChange={(event) => setPrivateKeyPath(event.target.value)} placeholder="~/.ssh/id_ed25519" />
                  </label>
                  <div className="field">
                    <span>Passphrase ключа (если есть)</span>
                    <div className="secret-input">
                      <input
                        type={showPassphrase ? "text" : "password"}
                        value={passphrase}
                        onChange={(event) => setPassphrase(event.target.value)}
                        placeholder="Необязательно"
                        autoComplete="off"
                      />
                      <button type="button" onClick={() => setShowPassphrase((value) => !value)} aria-label={showPassphrase ? "Скрыть passphrase" : "Показать passphrase"}>
                        {showPassphrase ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>
                </div>
              )}
              {method === "password" && (
                <div className="field">
                  <span>Пароль пользователя {username.trim() || "root"}</span>
                  <div className="secret-input">
                    <input
                      autoFocus
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="Введите пароль SSH"
                      autoComplete="off"
                    />
                    <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Скрыть пароль" : "Показать пароль"}>
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  <small className="field-hint">Пароль не записывается в профиль сервера или localStorage.</small>
                </div>
              )}
              {method !== "agent" && <label className="check-row"><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} /><span>Сохранить секрет в хранилище учётных данных ОС</span></label>}

              <div className={`fingerprint-card${probe ? " success" : ""}`}>
                <div className="fingerprint-heading"><KeyRound size={19} /><div><strong>Ключ хоста</strong><span>Проверьте fingerprint до первого входа</span></div></div>
                {probe ? (
                  <><code>{probe.fingerprint}</code><div className="probe-meta"><span>{probe.algorithm}</span><span>{probe.latencyMs} мс</span><span>{probe.banner}</span></div><label className="check-row"><input type="checkbox" checked={trustFingerprint} onChange={(event) => setTrustFingerprint(event.target.checked)} /><span>Я доверяю этому ключу хоста</span></label></>
                ) : (
                  <div className="fingerprint-empty"><ShieldAlert size={17} /><span>Без проверки приложение не сможет обнаружить подмену сервера.</span></div>
                )}
                {error && <p className="form-error">{error}</p>}
                <button type="button" className="button secondary" disabled={testing || !validConnection} onClick={test}>{testing ? <LoaderCircle className="spin" size={17} /> : <ShieldAlert size={17} />}{testing ? "Проверяем…" : "Получить ключ хоста"}</button>
              </div>
            </div>
          )}
        </div>

        <footer className="modal-footer">
          <span className="modal-hint">Секреты никогда не записываются в список серверов.</span>
          <div>
            {step === 2 && <button type="button" className="button ghost" onClick={() => setStep(1)}>Назад</button>}
            {step === 1 ? <button type="button" className="button primary" disabled={!validConnection} onClick={() => setStep(2)}>Продолжить</button> : <button type="button" className="button primary" disabled={!validConnection || !validAuth || (Boolean(probe) && !trustFingerprint)} onClick={submit}>Добавить сервер</button>}
          </div>
        </footer>
      </section>
    </div>
  );
}
