use std::{
    collections::HashMap,
    io::{ErrorKind, Read, Write},
    sync::mpsc::{self, Receiver, Sender, TryRecvError},
    thread,
    time::Duration,
};

use anyhow::{Context, Result};
use parking_lot::Mutex;
use ssh2::Session;
use tauri::{AppHandle, Emitter, Manager};

use crate::models::{TerminalExit, TerminalOutput};

pub struct TerminalManager {
    sessions: Mutex<HashMap<String, Sender<TerminalMessage>>>,
}

impl Default for TerminalManager {
    fn default() -> Self {
        Self {
            sessions: Mutex::new(HashMap::new()),
        }
    }
}

enum TerminalMessage {
    Input(Vec<u8>),
    Resize(u32, u32),
    Close,
}

pub fn start(
    app: AppHandle,
    manager: &TerminalManager,
    session_id: String,
    session: Session,
    cols: u32,
    rows: u32,
) -> Result<()> {
    let mut channel = session
        .channel_session()
        .context("Не удалось открыть канал терминала")?;
    channel
        .request_pty("xterm-256color", None, Some((cols.max(20), rows.max(5), 0, 0)))
        .context("Сервер не предоставил PTY")?;
    channel.shell().context("Не удалось запустить login shell")?;
    session.set_blocking(false);

    let (sender, receiver) = mpsc::channel();
    if let Some(previous) = manager.sessions.lock().insert(session_id.clone(), sender) {
        let _ = previous.send(TerminalMessage::Close);
    }

    thread::Builder::new()
        .name(format!("ssh-terminal-{session_id}"))
        .spawn(move || run_terminal(app, session_id, session, channel, receiver))
        .context("Не удалось запустить поток терминала")?;
    Ok(())
}

fn run_terminal(
    app: AppHandle,
    session_id: String,
    _session: Session,
    mut channel: ssh2::Channel,
    receiver: Receiver<TerminalMessage>,
) {
    let mut reason = None;
    let mut output = [0u8; 16 * 1024];

    'terminal: loop {
        loop {
            match receiver.try_recv() {
                Ok(TerminalMessage::Input(data)) => {
                    if let Err(error) = channel.write_all(&data) {
                        if error.kind() != ErrorKind::WouldBlock {
                            reason = Some(format!("Ошибка записи: {error}"));
                            break 'terminal;
                        }
                    }
                    let _ = channel.flush();
                }
                Ok(TerminalMessage::Resize(cols, rows)) => {
                    if let Err(error) = channel.request_pty_size(cols.max(20), rows.max(5), None, None) {
                        reason = Some(format!("Ошибка изменения размера PTY: {error}"));
                    }
                }
                Ok(TerminalMessage::Close) => {
                    let _ = channel.send_eof();
                    let _ = channel.close();
                    reason = Some("Отключено пользователем".to_string());
                    break 'terminal;
                }
                Err(TryRecvError::Empty) => break,
                Err(TryRecvError::Disconnected) => break 'terminal,
            }
        }

        match channel.read(&mut output) {
            Ok(0) => {}
            Ok(size) => emit_output(&app, &session_id, &output[..size]),
            Err(error) if error.kind() == ErrorKind::WouldBlock => {}
            Err(error) => {
                reason = Some(format!("Ошибка чтения: {error}"));
                break;
            }
        }

        {
            let mut stderr = channel.stderr();
            match stderr.read(&mut output) {
                Ok(0) => {}
                Ok(size) => emit_output(&app, &session_id, &output[..size]),
                Err(error) if error.kind() == ErrorKind::WouldBlock => {}
                Err(error) => {
                    reason = Some(format!("Ошибка stderr: {error}"));
                    break;
                }
            }
        }

        if channel.eof() {
            break;
        }
        thread::sleep(Duration::from_millis(8));
    }

    app.state::<TerminalManager>()
        .sessions
        .lock()
        .remove(&session_id);
    let _ = app.emit(
        "terminal-exit",
        TerminalExit {
            session_id,
            reason,
        },
    );
}

fn emit_output(app: &AppHandle, session_id: &str, bytes: &[u8]) {
    if bytes.is_empty() {
        return;
    }
    let _ = app.emit(
        "terminal-output",
        TerminalOutput {
            session_id: session_id.to_string(),
            data: String::from_utf8_lossy(bytes).into_owned(),
        },
    );
}

pub fn write(manager: &TerminalManager, session_id: &str, data: String) -> Result<()> {
    let sender = manager
        .sessions
        .lock()
        .get(session_id)
        .cloned()
        .context("Терминальная сессия не найдена")?;
    sender
        .send(TerminalMessage::Input(data.into_bytes()))
        .context("Терминальная сессия уже закрыта")
}

pub fn resize(manager: &TerminalManager, session_id: &str, cols: u32, rows: u32) -> Result<()> {
    let sender = manager
        .sessions
        .lock()
        .get(session_id)
        .cloned()
        .context("Терминальная сессия не найдена")?;
    sender
        .send(TerminalMessage::Resize(cols, rows))
        .context("Терминальная сессия уже закрыта")
}

pub fn disconnect(manager: &TerminalManager, session_id: &str) {
    if let Some(sender) = manager.sessions.lock().remove(session_id) {
        let _ = sender.send(TerminalMessage::Close);
    }
}
