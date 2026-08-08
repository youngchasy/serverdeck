use std::{
    net::{TcpStream, ToSocketAddrs},
    path::{Path, PathBuf},
    time::{Duration, Instant},
};

use anyhow::{anyhow, bail, Context, Result};
use base64::{engine::general_purpose::STANDARD, Engine};
use sha2::{Digest, Sha256};
use ssh2::{KeyboardInteractivePrompt, Prompt, Session};

use crate::models::{AuthRequest, HostProbe, ServerTarget};

const KEYRING_SERVICE: &str = "com.serverdeck.credentials";

struct PasswordPrompter {
    password: String,
}

impl KeyboardInteractivePrompt for PasswordPrompter {
    fn prompt<'a>(
        &mut self,
        _username: &str,
        _instructions: &str,
        prompts: &[Prompt<'a>],
    ) -> Vec<String> {
        prompts.iter().map(|_| self.password.clone()).collect()
    }
}

struct TransportInfo {
    session: Session,
    fingerprint: String,
    algorithm: String,
    latency_ms: u128,
    banner: Option<String>,
}

fn connect_transport(server: &ServerTarget) -> Result<TransportInfo> {
    if server.host.trim().is_empty() || server.port == 0 {
        bail!("Некорректный адрес сервера");
    }

    let started = Instant::now();
    let addresses: Vec<_> = (server.host.as_str(), server.port)
        .to_socket_addrs()
        .with_context(|| format!("Не удалось разрешить имя {}", server.host))?
        .collect();
    if addresses.is_empty() {
        bail!("Для {} не найден сетевой адрес", server.host);
    }

    let mut last_error = None;
    let mut tcp = None;
    for address in addresses {
        match TcpStream::connect_timeout(&address, Duration::from_secs(8)) {
            Ok(stream) => {
                tcp = Some(stream);
                break;
            }
            Err(error) => last_error = Some(error),
        }
    }
    let stream = tcp.ok_or_else(|| {
        anyhow!(
            "Не удалось подключиться к {}:{}: {}",
            server.host,
            server.port,
            last_error
                .map(|error| error.to_string())
                .unwrap_or_else(|| "нет доступных адресов".to_string())
        )
    })?;
    stream.set_nodelay(true).ok();
    stream.set_read_timeout(Some(Duration::from_secs(15))).ok();
    stream.set_write_timeout(Some(Duration::from_secs(15))).ok();

    let mut session = Session::new().context("Не удалось создать SSH-сессию")?;
    session.set_timeout(15_000);
    session.set_tcp_stream(stream);
    session
        .handshake()
        .with_context(|| format!("SSH handshake с {} завершился ошибкой", server.host))?;

    let (key, kind) = session
        .host_key()
        .ok_or_else(|| anyhow!("Сервер не предоставил host key"))?;
    let fingerprint = format!("SHA256:{}", STANDARD.encode(Sha256::digest(key)));
    let algorithm = host_key_algorithm(&format!("{kind:?}"));

    if let Some(expected) = server.fingerprint.as_deref() {
        if normalize_fingerprint(expected) != normalize_fingerprint(&fingerprint) {
            bail!(
                "Host key изменился. Ожидался {}, получен {}. Подключение остановлено.",
                expected,
                fingerprint
            );
        }
    }

    Ok(TransportInfo {
        banner: session.banner().map(str::to_owned),
        session,
        fingerprint,
        algorithm,
        latency_ms: started.elapsed().as_millis(),
    })
}

fn normalize_fingerprint(value: &str) -> String {
    value
        .trim()
        .strip_prefix("SHA256:")
        .unwrap_or(value.trim())
        .trim_end_matches('=')
        .to_string()
}

fn host_key_algorithm(debug_name: &str) -> String {
    let normalized = debug_name.to_ascii_lowercase();
    if normalized.contains("ed25519") {
        "ssh-ed25519".to_string()
    } else if normalized.contains("ecdsa256") {
        "ecdsa-sha2-nistp256".to_string()
    } else if normalized.contains("ecdsa384") {
        "ecdsa-sha2-nistp384".to_string()
    } else if normalized.contains("ecdsa521") {
        "ecdsa-sha2-nistp521".to_string()
    } else if normalized.contains("rsa") {
        "ssh-rsa".to_string()
    } else if normalized.contains("dss") {
        "ssh-dss".to_string()
    } else {
        debug_name.to_string()
    }
}

pub fn probe(server: &ServerTarget) -> Result<HostProbe> {
    let transport = connect_transport(server)?;
    Ok(HostProbe {
        latency_ms: transport.latency_ms,
        fingerprint: transport.fingerprint,
        algorithm: transport.algorithm,
        banner: transport.banner,
    })
}

pub fn connect_authenticated(server: &ServerTarget, supplied: Option<AuthRequest>) -> Result<Session> {
    let transport = connect_transport(server)?;
    let session = transport.session;
    let auth = resolve_auth(&server.id, supplied)?.unwrap_or(AuthRequest {
        method: "agent".to_string(),
        password: None,
        private_key_path: None,
        passphrase: None,
    });

    match auth.method.as_str() {
        "agent" => session
            .userauth_agent(&server.username)
            .context("SSH-agent не ответил или не содержит подходящего ключа")?,
        "password" => {
            let password = auth.password.as_deref().ok_or_else(|| {
                anyhow!("Пароль не передан и не найден в системном хранилище")
            })?;
            if session.userauth_password(&server.username, password).is_err() {
                let mut prompter = PasswordPrompter {
                    password: password.to_string(),
                };
                session
                    .userauth_keyboard_interactive(&server.username, &mut prompter)
                    .context("Сервер отклонил пароль")?;
            }
        }
        "key" => {
            let path = auth
                .private_key_path
                .as_deref()
                .ok_or_else(|| anyhow!("Не указан путь к приватному ключу"))?;
            let path = expand_home(path);
            session
                .userauth_pubkey_file(
                    &server.username,
                    None,
                    &path,
                    auth.passphrase.as_deref(),
                )
                .with_context(|| format!("Не удалось войти с ключом {}", path.display()))?;
        }
        method => bail!("Неподдерживаемый способ аутентификации: {method}"),
    }

    if !session.authenticated() {
        bail!("SSH-аутентификация не завершена");
    }
    Ok(session)
}

fn expand_home(path: &str) -> PathBuf {
    if path == "~" {
        return dirs::home_dir().unwrap_or_else(|| PathBuf::from(path));
    }
    if let Some(rest) = path.strip_prefix("~/").or_else(|| path.strip_prefix("~\\")) {
        if let Some(home) = dirs::home_dir() {
            return home.join(rest);
        }
    }
    Path::new(path).to_path_buf()
}

fn resolve_auth(server_id: &str, supplied: Option<AuthRequest>) -> Result<Option<AuthRequest>> {
    if let Some(auth) = supplied {
        let incomplete = (auth.method == "password" && auth.password.as_deref().unwrap_or_default().is_empty())
            || (auth.method == "key"
                && auth.private_key_path.as_deref().unwrap_or_default().is_empty());
        if incomplete {
            if let Some(stored) = load_credential(server_id)? {
                return Ok(Some(stored));
            }
        }
        return Ok(Some(auth));
    }
    load_credential(server_id)
}

fn keyring_entry(server_id: &str) -> Result<keyring::Entry> {
    keyring::Entry::new(KEYRING_SERVICE, server_id).context("Хранилище учётных данных недоступно")
}

pub fn store_credential(server_id: &str, auth: &AuthRequest) -> Result<()> {
    if server_id.trim().is_empty() {
        bail!("Пустой идентификатор сервера");
    }
    let serialized = serde_json::to_string(auth).context("Не удалось сериализовать секрет")?;
    keyring_entry(server_id)?
        .set_password(&serialized)
        .context("Не удалось сохранить секрет в системном хранилище")
}

pub fn load_credential(server_id: &str) -> Result<Option<AuthRequest>> {
    let entry = keyring_entry(server_id)?;
    match entry.get_password() {
        Ok(serialized) => Ok(Some(
            serde_json::from_str(&serialized).context("Сохранённый секрет повреждён")?,
        )),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(error) => Err(anyhow!(error)).context("Не удалось прочитать системное хранилище"),
    }
}

pub fn credential_exists(server_id: &str) -> bool {
    keyring_entry(server_id)
        .and_then(|entry| entry.get_password().map_err(anyhow::Error::from))
        .is_ok()
}

pub fn remove_credential(server_id: &str) -> Result<()> {
    let entry = keyring_entry(server_id)?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(anyhow!(error)).context("Не удалось удалить секрет"),
    }
}
