import { useEffect, useRef, useState } from "react";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { Clipboard, Copy, LoaderCircle, Maximize2, Power, RotateCcw, TerminalSquare } from "lucide-react";
import { ConnectionCard } from "../components/ConnectionCard";
import {
  connectTerminal,
  createSessionId,
  disconnectTerminal,
  listenTerminal,
  resizeTerminal,
  saveCredential,
  writeTerminal
} from "../lib/bridge";
import { errorMessage, hostLabel } from "../lib/utils";
import type { AuthRequest, ServerProfile, ThemeMode } from "../types";

interface TerminalViewProps {
  server: ServerProfile;
  theme: ThemeMode;
  fontSize: number;
  initialAuth: AuthRequest;
  onAuthChange: (auth: AuthRequest) => void;
  onNotify: (title: string, description?: string, tone?: "success" | "error" | "info") => void;
}

const terminalTheme = (mode: ThemeMode) => mode === "light" ? {
  background: "#f5f7f5",
  foreground: "#202622",
  cursor: "#277b4d",
  selectionBackground: "#70d99b55",
  black: "#242924",
  brightBlack: "#6e766f",
  green: "#277b4d",
  brightGreen: "#35a968",
  blue: "#4168c8",
  brightBlue: "#668cff"
} : {
  background: "#0c110e",
  foreground: "#d9e2dc",
  cursor: "#70d99b",
  selectionBackground: "#70d99b44",
  black: "#101511",
  brightBlack: "#667069",
  green: "#70d99b",
  brightGreen: "#9be9b8",
  blue: "#8ca8ff",
  brightBlue: "#afc0ff"
};

export function TerminalView({ server, theme, fontSize, initialAuth, onAuthChange, onNotify }: TerminalViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const sessionIdRef = useRef(createSessionId());
  const connectedRef = useRef(false);
  const unlistenRef = useRef<(() => void) | null>(null);
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [connectionError, setConnectionError] = useState("");
  const [initializationError, setInitializationError] = useState("");
  const [terminalReady, setTerminalReady] = useState(false);
  const [terminalGeneration, setTerminalGeneration] = useState(0);
  const [auth, setAuth] = useState(initialAuth);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    let terminal: Terminal | null = null;
    let observer: ResizeObserver | null = null;
    let fitFrame = 0;
    setInitializationError("");
    setTerminalReady(false);
    sessionIdRef.current = createSessionId();

    const fitSafely = () => {
      if (cancelled || !terminal || !fitRef.current || container.clientWidth < 20 || container.clientHeight < 20) return;
      try {
        fitRef.current.fit();
        if (connectedRef.current) {
          void resizeTerminal(sessionIdRef.current, terminal.cols, terminal.rows);
        }
      } catch (reason) {
        console.warn("xterm resize skipped", reason);
      }
    };

    const initializeFrame = window.requestAnimationFrame(() => {
      if (cancelled) return;
      try {
        container.replaceChildren();
        terminal = new Terminal({
          cursorBlink: true,
          cursorStyle: "bar",
          fontFamily: '"JetBrains Mono", "SFMono-Regular", Consolas, "Liberation Mono", monospace',
          fontSize,
          lineHeight: 1.3,
          scrollback: 10_000,
          theme: terminalTheme(theme),
          allowProposedApi: false
        });
        const fit = new FitAddon();
        terminal.loadAddon(fit);
        terminal.open(container);
        terminalRef.current = terminal;
        fitRef.current = fit;
        terminal.writeln("\u001b[1;32mServerDeck Secure Terminal\u001b[0m");
        terminal.writeln("Готов к подключению: " + hostLabel(server));
        terminal.onData((data) => {
          if (connectedRef.current) void writeTerminal(sessionIdRef.current, data);
        });
        if (typeof ResizeObserver !== "undefined") {
          observer = new ResizeObserver(() => {
            window.cancelAnimationFrame(fitFrame);
            fitFrame = window.requestAnimationFrame(fitSafely);
          });
          observer.observe(container);
        }
        if (!cancelled) setTerminalReady(true);
        fitFrame = window.requestAnimationFrame(fitSafely);
      } catch (reason) {
        const message = errorMessage(reason);
        terminal?.dispose();
        terminal = null;
        terminalRef.current = null;
        fitRef.current = null;
        if (!cancelled) {
          setInitializationError(message);
          onNotify("Терминал не удалось запустить", message, "error");
        }
      }
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(initializeFrame);
      window.cancelAnimationFrame(fitFrame);
      observer?.disconnect();
      connectedRef.current = false;
      unlistenRef.current?.();
      unlistenRef.current = null;
      void disconnectTerminal(sessionIdRef.current);
      terminal?.dispose();
      container.replaceChildren();
      terminalRef.current = null;
      fitRef.current = null;
    };
  }, [server.id, terminalGeneration]);

  useEffect(() => {
    if (!terminalRef.current) return;
    try {
      terminalRef.current.options.theme = terminalTheme(theme);
      terminalRef.current.options.fontSize = fontSize;
      if (containerRef.current && containerRef.current.clientWidth > 20 && containerRef.current.clientHeight > 20) {
        fitRef.current?.fit();
      }
    } catch (reason) {
      console.warn("xterm appearance update skipped", reason);
    }
  }, [fontSize, theme]);

  const connect = async (nextAuth = auth, remember = false) => {
    setConnecting(true);
    setConnectionError("");
    setAuth(nextAuth);
    onAuthChange(nextAuth);
    const terminal = terminalRef.current;
    if (!terminal || !terminalReady) {
      setConnectionError("Терминал ещё инициализируется. Повторите через секунду.");
      setConnecting(false);
      return;
    }
    try {
      if (remember) await saveCredential(server.id, nextAuth);
      terminal.writeln("\r\n\u001b[38;5;244mУстанавливаем защищённое соединение…\u001b[0m");
      unlistenRef.current?.();
      unlistenRef.current = await listenTerminal(
        sessionIdRef.current,
        (data) => terminal.write(data),
        (reason) => {
          connectedRef.current = false;
          setConnected(false);
          terminal.writeln("\r\n\u001b[31mСессия завершена" + (reason ? ": " + reason : "") + "\u001b[0m");
        }
      );
      await connectTerminal(sessionIdRef.current, server, nextAuth, terminal.cols, terminal.rows);
      connectedRef.current = true;
      setConnected(true);
      terminal.focus();
    } catch (reason) {
      const message = errorMessage(reason);
      setConnectionError(message);
      terminal.writeln("\r\n\u001b[31mОшибка: " + message + "\u001b[0m");
    } finally {
      setConnecting(false);
    }
  };

  const disconnect = async () => {
    await disconnectTerminal(sessionIdRef.current);
    connectedRef.current = false;
    setConnected(false);
    terminalRef.current?.writeln("\r\n\u001b[38;5;244mСоединение закрыто пользователем.\u001b[0m");
  };

  const copySelection = async () => {
    const selection = terminalRef.current?.getSelection();
    if (!selection) return;
    try {
      await navigator.clipboard.writeText(selection);
      onNotify("Скопировано", "Выделение терминала помещено в буфер", "success");
    } catch (reason) {
      onNotify("Не удалось скопировать", errorMessage(reason), "error");
    }
  };

  const pasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      terminalRef.current?.paste(text);
    } catch (reason) {
      onNotify("Не удалось прочитать буфер", errorMessage(reason), "error");
    }
  };

  return (
    <div className="page terminal-page">
      <section className="terminal-shell card">
        <header className="terminal-toolbar">
          <div className="terminal-tabs">
            <div className="terminal-tab active"><TerminalSquare size={16} /><span>{server.name}</span><StatusDotLike connected={connected} /></div>
          </div>
          <div className="terminal-actions">
            <span className="terminal-target">{hostLabel(server)}</span>
            <button className="icon-button ghost" onClick={copySelection} title="Копировать"><Copy size={16} /></button>
            <button className="icon-button ghost" onClick={pasteClipboard} title="Вставить"><Clipboard size={16} /></button>
            <button className="icon-button ghost" onClick={() => {
              try { fitRef.current?.fit(); } catch (reason) { onNotify("Не удалось изменить размер", errorMessage(reason), "error"); }
            }} title="Подогнать"><Maximize2 size={16} /></button>
            {connected
              ? <button className="button danger subtle" onClick={disconnect}><Power size={16} />Отключить</button>
              : <button className="button secondary" disabled={connecting} onClick={() => connect()}>{connecting ? <LoaderCircle className="spin" size={16} /> : <Power size={16} />}Подключить</button>}
          </div>
        </header>
        <div className="terminal-stage">
          <div className="terminal-container" ref={containerRef} />
          {!connected && (
            <div className="terminal-connect-overlay">
              {initializationError ? (
                <div className="terminal-init-card">
                  <RotateCcw size={24} />
                  <strong>Не удалось подготовить терминал</strong>
                  <span>{initializationError}</span>
                  <button className="button primary" onClick={() => setTerminalGeneration((value) => value + 1)}>Повторить</button>
                </div>
              ) : terminalReady ? (
                <ConnectionCard server={server} auth={auth} busy={connecting} onConnect={connect} title="Открыть SSH-терминал" />
              ) : (
                <div className="terminal-init-card"><LoaderCircle className="spin" size={24} /><strong>Подготавливаем xterm…</strong></div>
              )}
              {connectionError && <div className="terminal-error"><RotateCcw size={16} /><span>{connectionError}</span></div>}
            </div>
          )}
        </div>
        <footer className="terminal-statusbar">
          <span><i className={connected ? "connected" : ""} />{connected ? "SSH соединён" : "SSH отключён"}</span>
          <span>UTF-8</span>
          <span>xterm-256color</span>
          <span>{terminalRef.current?.cols ?? 80} × {terminalRef.current?.rows ?? 24}</span>
          <span>Fingerprint: {server.fingerprint ? server.fingerprint.slice(0, 22) + "…" : "не закреплён"}</span>
        </footer>
      </section>
      <aside className="terminal-snippets card">
        <header><span className="eyebrow">КОМАНДЫ</span><h3>Быстрые фрагменты</h3></header>
        {[
          ["Нагрузка", "uptime && free -h"],
          ["Диск", "df -hT"],
          ["Ошибки служб", "systemctl --failed"],
          ["Последние входы", "last -n 10"],
          ["Docker", "docker ps --format 'table {{.Names}}\\t{{.Status}}'"]
        ].map(([label, command]) => (
          <button key={label} onClick={() => {
            if (connectedRef.current) void writeTerminal(sessionIdRef.current, command + "\r");
          }}>
            <span>{label}</span><code>{command}</code>
          </button>
        ))}
      </aside>
    </div>
  );
}

function StatusDotLike({ connected }: { connected: boolean }) {
  return <i className={"terminal-connection-dot" + (connected ? " connected" : "")} />;
}
