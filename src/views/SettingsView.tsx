import { useState } from "react";
import {
  Bell,
  Check,
  ChevronRight,
  Database,
  Laptop,
  Minus,
  Monitor,
  Moon,
  Palette,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sun,
  TerminalSquare,
  Trash2
} from "lucide-react";
import { deleteCredential } from "../lib/bridge";
import { hostLabel } from "../lib/utils";
import type { AppSettings, ServerProfile, ThemeMode } from "../types";

interface SettingsViewProps {
  settings: AppSettings;
  servers: ServerProfile[];
  onSettingsChange: (settings: AppSettings) => void;
  onRemoveServer: (id: string) => void;
  onNotify: (title: string, description?: string, tone?: "success" | "error" | "info") => void;
}

type SettingsSectionId = "interface" | "connections" | "terminal" | "security" | "notifications";

function Toggle({ checked, onChange }: { checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <button
      type="button"
      className={"switch" + (checked ? " checked" : "")}
      onClick={() => onChange(!checked)}
      role="switch"
      aria-checked={checked}
    >
      <i />
    </button>
  );
}

export function SettingsView({ settings, servers, onSettingsChange, onRemoveServer, onNotify }: SettingsViewProps) {
  const [activeSection, setActiveSection] = useState<SettingsSectionId>("interface");
  const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    onSettingsChange({ ...settings, [key]: value });
  };

  const navItems: Array<{ id: SettingsSectionId; label: string; icon: typeof Palette }> = [
    { id: "interface", label: "Интерфейс", icon: Palette },
    { id: "connections", label: "Подключения", icon: Database },
    { id: "terminal", label: "Терминал", icon: TerminalSquare },
    { id: "security", label: "Безопасность", icon: ShieldCheck },
    { id: "notifications", label: "Уведомления", icon: Bell }
  ];

  const scrollToSection = (id: SettingsSectionId) => {
    setActiveSection(id);
    document.getElementById("settings-" + id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const remove = async (server: ServerProfile) => {
    if (!window.confirm("Удалить подключение «" + server.name + "»?")) return;
    try {
      await deleteCredential(server.id);
    } catch {
      // Профиль можно удалить даже при недоступном системном хранилище.
    }
    onRemoveServer(server.id);
    onNotify("Подключение удалено", server.name, "success");
  };

  const themeOptions: Array<{ id: ThemeMode; label: string; icon: typeof Sun }> = [
    { id: "light", label: "Светлая", icon: Sun },
    { id: "dark", label: "Тёмная", icon: Moon },
    { id: "system", label: "Системная", icon: Laptop }
  ];

  const changeScale = (delta: number) => {
    update("interfaceScale", Math.min(150, Math.max(75, settings.interfaceScale + delta)));
  };

  return (
    <div className="page settings-page">
      <div className="settings-layout">
        <nav className="settings-nav card" aria-label="Разделы настроек">
          <span className="eyebrow">НАСТРОЙКИ</span>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                type="button"
                className={activeSection === item.id ? "active" : ""}
                key={item.id}
                onClick={() => scrollToSection(item.id)}
                aria-current={activeSection === item.id ? "page" : undefined}
              >
                <Icon size={17} />
                {item.label}
                <ChevronRight size={15} />
              </button>
            );
          })}
          <div className="settings-version">
            <div className="brand-mark small"><span /><span /><span /></div>
            <div><strong>ServerDeck</strong><span>версия 1.0.0</span></div>
          </div>
        </nav>

        <main className="settings-content">
          <section className="settings-section card" id="settings-interface">
            <header>
              <span className="settings-section-icon"><Palette size={19} /></span>
              <div><h2>Внешний вид</h2><p>Тема, масштаб и плотность интерфейса</p></div>
            </header>
            <div className="settings-row vertical">
              <div>
                <strong>Тема приложения</strong>
                <span>Системная тема следует настройкам операционной системы</span>
              </div>
              <div className="theme-cards">
                {themeOptions.map((option) => {
                  const Icon = option.icon;
                  return (
                    <button
                      type="button"
                      className={settings.theme === option.id ? "selected" : ""}
                      key={option.id}
                      onClick={() => update("theme", option.id)}
                    >
                      <span className={"theme-preview " + option.id}><i /><i /><i /></span>
                      <span><Icon size={16} />{option.label}</span>
                      {settings.theme === option.id && <Check className="theme-check" size={15} />}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="settings-row">
              <div>
                <strong>Масштаб интерфейса</strong>
                <span>Ctrl/Cmd + «+», «−» и «0» работают из любого раздела</span>
              </div>
              <div className="scale-control" aria-label="Масштаб интерфейса">
                <button type="button" onClick={() => changeScale(-5)} disabled={settings.interfaceScale <= 75} title="Уменьшить">
                  <Minus size={15} />
                </button>
                <input
                  type="range"
                  min={75}
                  max={150}
                  step={5}
                  value={settings.interfaceScale}
                  onChange={(event) => update("interfaceScale", Number(event.target.value))}
                  aria-label="Масштаб"
                />
                <b>{settings.interfaceScale}%</b>
                <button type="button" onClick={() => changeScale(5)} disabled={settings.interfaceScale >= 150} title="Увеличить">
                  <Plus size={15} />
                </button>
                <button type="button" onClick={() => update("interfaceScale", 100)} disabled={settings.interfaceScale === 100} title="Вернуть 100%">
                  <RotateCcw size={14} />
                </button>
              </div>
            </div>
            <div className="settings-row">
              <div>
                <strong>Компактное боковое меню</strong>
                <span>Оставить только иконки серверов и разделов</span>
              </div>
              <Toggle checked={settings.compactSidebar} onChange={(value) => update("compactSidebar", value)} />
            </div>
          </section>

          <section className="settings-section card connections-settings" id="settings-connections">
            <header>
              <span className="settings-section-icon"><Database size={19} /></span>
              <div><h2>Подключения</h2><p>Мониторинг, профили серверов и ключи хостов</p></div>
            </header>
            <div className="settings-row">
              <div>
                <strong>Интервал опроса</strong>
                <span>Чаще — актуальнее, но больше SSH-запросов</span>
              </div>
              <label className="range-control">
                <input
                  type="range"
                  min={5}
                  max={60}
                  step={5}
                  value={settings.pollingSeconds}
                  onChange={(event) => update("pollingSeconds", Number(event.target.value))}
                />
                <b>{settings.pollingSeconds} сек</b>
              </label>
            </div>
            <div className="connection-settings-list">
              {servers.map((server) => (
                <div className="connection-settings-row" key={server.id}>
                  <span
                    className="server-avatar"
                    style={{ "--server-accent": server.accent } as React.CSSProperties}
                  >
                    {server.name[0]}
                  </span>
                  <div><strong>{server.name}</strong><span>{hostLabel(server)}</span></div>
                  <span className="auth-chip">
                    {server.authMethod === "agent" ? "SSH-agent" : server.authMethod === "key" ? "Ключ" : "Пароль"}
                  </span>
                  <span className={"fingerprint-chip" + (server.fingerprint ? " verified" : "")}>
                    <ShieldCheck size={14} />
                    {server.fingerprint ? "Ключ закреплён" : "Без fingerprint"}
                  </span>
                  <button type="button" className="icon-button danger-icon" onClick={() => remove(server)} title="Удалить">
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
              {!servers.length && (
                <div className="settings-empty">
                  <Database size={21} />
                  <span>Подключений пока нет. Добавьте первый сервер кнопкой в верхней панели.</span>
                </div>
              )}
            </div>
            <footer className="settings-section-footer">
              <span>Пароли и passphrase хранятся отдельно в защищённом хранилище операционной системы.</span>
            </footer>
          </section>

          <section className="settings-section card" id="settings-terminal">
            <header>
              <span className="settings-section-icon"><TerminalSquare size={19} /></span>
              <div><h2>Терминал</h2><p>Параметры встроенного xterm</p></div>
            </header>
            <div className="settings-row">
              <div>
                <strong>Размер шрифта</strong>
                <span>Моноширинный шрифт терминала</span>
              </div>
              <div className="number-stepper">
                <button type="button" onClick={() => update("terminalFontSize", Math.max(10, settings.terminalFontSize - 1))}>−</button>
                <b>{settings.terminalFontSize} px</b>
                <button type="button" onClick={() => update("terminalFontSize", Math.min(22, settings.terminalFontSize + 1))}>+</button>
              </div>
            </div>
          </section>

          <section className="settings-section card" id="settings-security">
            <header>
              <span className="settings-section-icon"><ShieldCheck size={19} /></span>
              <div><h2>Безопасность</h2><p>Отображение чувствительных данных и подтверждения</p></div>
            </header>
            <div className="settings-row">
              <div>
                <strong>Маскировать IP-адреса</strong>
                <span>Скрывает часть адреса в событиях доступа</span>
              </div>
              <Toggle checked={settings.maskIpAddresses} onChange={(value) => update("maskIpAddresses", value)} />
            </div>
            <div className="settings-row">
              <div>
                <strong>Подтверждать опасные действия</strong>
                <span>Запрашивать подтверждение перед удалением и остановкой служб</span>
              </div>
              <Toggle checked={settings.confirmDangerousActions} onChange={(value) => update("confirmDangerousActions", value)} />
            </div>
            <div className="settings-security-note">
              <ShieldCheck size={22} />
              <div>
                <strong>Безопасность по умолчанию</strong>
                <p>WebView не получает прямой доступ к SSH и системному хранилищу. Эти операции выполняются ограниченным набором Rust-команд.</p>
              </div>
              <Monitor size={20} />
            </div>
          </section>

          <section className="settings-section card" id="settings-notifications">
            <header>
              <span className="settings-section-icon"><Bell size={19} /></span>
              <div><h2>Уведомления</h2><p>Сообщения о выполненных действиях</p></div>
            </header>
            <div className="settings-row">
              <div>
                <strong>Уведомления внутри приложения</strong>
                <span>Показывать сообщения об успешных операциях и изменениях</span>
              </div>
              <Toggle checked={settings.notificationsEnabled} onChange={(value) => update("notificationsEnabled", value)} />
            </div>
            <div className="settings-row vertical alert-thresholds-row">
              <div>
                <strong>Пороговые предупреждения</strong>
                <span>Событие создаётся один раз и закрывается после восстановления показателя</span>
              </div>
              <div className="alert-threshold-grid">
                {([
                  ["alertCpuPercent", "CPU", settings.alertCpuPercent],
                  ["alertMemoryPercent", "RAM", settings.alertMemoryPercent],
                  ["alertDiskPercent", "Диск", settings.alertDiskPercent]
                ] as const).map(([key, label, value]) => (
                  <label key={key}>
                    <span>{label}</span>
                    <input type="range" min={50} max={99} step={1} value={value} onChange={(event) => update(key, Number(event.target.value))} />
                    <b>{value}%</b>
                  </label>
                ))}
              </div>
            </div>
            <div className="settings-row">
              <div>
                <strong>Тихие часы</strong>
                <span>События сохраняются в центре, но всплывающие сообщения не мешают</span>
              </div>
              <div className="quiet-hours-control">
                <Toggle checked={settings.quietHoursEnabled} onChange={(value) => update("quietHoursEnabled", value)} />
                <input type="time" value={settings.quietHoursStart} onChange={(event) => update("quietHoursStart", event.target.value)} disabled={!settings.quietHoursEnabled} aria-label="Начало тихих часов" />
                <span>—</span>
                <input type="time" value={settings.quietHoursEnd} onChange={(event) => update("quietHoursEnd", event.target.value)} disabled={!settings.quietHoursEnabled} aria-label="Окончание тихих часов" />
              </div>
            </div>
            <div className="settings-note">
              Критические ошибки подключения продолжают отображаться, даже если обычные уведомления отключены.
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
