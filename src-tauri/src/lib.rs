mod local_files;
mod models;
mod remote;
mod sftp;
mod ssh;
mod terminal;

use anyhow::{bail, Result};
use models::{
    ActivityEvent, AuthRequest, CommandResult, HostProbe, LocalEditFile, RemoteEntry, ServerMetrics,
    ServerTarget, ServiceInfo,
};
use tauri::{AppHandle, Manager, State};

async fn blocking<T, F>(operation: F) -> std::result::Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(operation)
        .await
        .map_err(|error| format!("Внутренняя ошибка задачи: {error}"))?
        .map_err(|error| format!("{error:#}"))
}

#[tauri::command]
async fn probe_host(server: ServerTarget) -> std::result::Result<HostProbe, String> {
    blocking(move || ssh::probe(&server)).await
}

#[tauri::command]
async fn collect_metrics(
    server: ServerTarget,
    auth: Option<AuthRequest>,
) -> std::result::Result<ServerMetrics, String> {
    blocking(move || {
        let session = ssh::connect_authenticated(&server, auth)?;
        remote::metrics(&session)
    })
    .await
}

#[tauri::command]
async fn collect_activity(
    server: ServerTarget,
    auth: Option<AuthRequest>,
    since_hours: u32,
) -> std::result::Result<Vec<ActivityEvent>, String> {
    blocking(move || {
        let session = ssh::connect_authenticated(&server, auth)?;
        remote::activity(&session, &server.id, since_hours)
    })
    .await
}

#[tauri::command]
async fn list_services(
    server: ServerTarget,
    auth: Option<AuthRequest>,
) -> std::result::Result<Vec<ServiceInfo>, String> {
    blocking(move || {
        let session = ssh::connect_authenticated(&server, auth)?;
        remote::services(&session)
    })
    .await
}

#[tauri::command]
async fn control_service(
    server: ServerTarget,
    auth: Option<AuthRequest>,
    service_name: String,
    action: String,
) -> std::result::Result<CommandResult, String> {
    blocking(move || {
        let session = ssh::connect_authenticated(&server, auth)?;
        remote::service_action(&session, &service_name, &action)
    })
    .await
}

#[tauri::command]
async fn run_command(
    server: ServerTarget,
    auth: Option<AuthRequest>,
    command: String,
) -> std::result::Result<CommandResult, String> {
    blocking(move || {
        if command.is_empty() || command.len() > 64 * 1024 || command.contains('\0') {
            bail!("Команда пуста или превышает допустимый размер");
        }
        let session = ssh::connect_authenticated(&server, auth)?;
        remote::execute(&session, &command)
    })
    .await
}

#[tauri::command]
async fn terminal_connect(
    app: AppHandle,
    session_id: String,
    server: ServerTarget,
    auth: Option<AuthRequest>,
    cols: u32,
    rows: u32,
) -> std::result::Result<(), String> {
    blocking(move || {
        if session_id.is_empty() || session_id.len() > 128 {
            bail!("Некорректный идентификатор терминала");
        }
        let session = ssh::connect_authenticated(&server, auth)?;
        let event_app = app.clone();
        let manager = app.state::<terminal::TerminalManager>();
        terminal::start(event_app, &manager, session_id, session, cols, rows)
    })
    .await
}

#[tauri::command]
fn terminal_write(
    state: State<'_, terminal::TerminalManager>,
    session_id: String,
    data: String,
) -> std::result::Result<(), String> {
    if data.len() > 1024 * 1024 {
        return Err("Слишком большой блок данных для терминала".to_string());
    }
    terminal::write(&state, &session_id, data).map_err(|error| format!("{error:#}"))
}

#[tauri::command]
fn terminal_resize(
    state: State<'_, terminal::TerminalManager>,
    session_id: String,
    cols: u32,
    rows: u32,
) -> std::result::Result<(), String> {
    terminal::resize(&state, &session_id, cols.clamp(20, 1000), rows.clamp(5, 1000))
        .map_err(|error| format!("{error:#}"))
}

#[tauri::command]
fn terminal_disconnect(state: State<'_, terminal::TerminalManager>, session_id: String) {
    terminal::disconnect(&state, &session_id);
}

#[tauri::command]
async fn sftp_list(
    server: ServerTarget,
    auth: Option<AuthRequest>,
    path: String,
) -> std::result::Result<Vec<RemoteEntry>, String> {
    blocking(move || {
        let session = ssh::connect_authenticated(&server, auth)?;
        sftp::list(&session, &path)
    })
    .await
}

#[tauri::command]
async fn sftp_create_directory(
    server: ServerTarget,
    auth: Option<AuthRequest>,
    path: String,
) -> std::result::Result<(), String> {
    blocking(move || {
        let session = ssh::connect_authenticated(&server, auth)?;
        sftp::create_directory(&session, &path)
    })
    .await
}

#[tauri::command]
async fn sftp_remove(
    server: ServerTarget,
    auth: Option<AuthRequest>,
    path: String,
    is_directory: bool,
) -> std::result::Result<(), String> {
    blocking(move || {
        let session = ssh::connect_authenticated(&server, auth)?;
        sftp::remove(&session, &path, is_directory)
    })
    .await
}

#[tauri::command]
async fn sftp_rename(
    server: ServerTarget,
    auth: Option<AuthRequest>,
    source_path: String,
    target_path: String,
) -> std::result::Result<(), String> {
    blocking(move || {
        let session = ssh::connect_authenticated(&server, auth)?;
        sftp::rename(&session, &source_path, &target_path)
    })
    .await
}

#[tauri::command]
async fn sftp_upload(
    server: ServerTarget,
    auth: Option<AuthRequest>,
    local_path: String,
    remote_path: String,
) -> std::result::Result<u64, String> {
    blocking(move || {
        let session = ssh::connect_authenticated(&server, auth)?;
        sftp::upload(&session, &local_path, &remote_path)
    })
    .await
}

#[tauri::command]
async fn sftp_download(
    server: ServerTarget,
    auth: Option<AuthRequest>,
    remote_path: String,
    local_path: String,
) -> std::result::Result<u64, String> {
    blocking(move || {
        let session = ssh::connect_authenticated(&server, auth)?;
        sftp::download(&session, &remote_path, &local_path)
    })
    .await
}

#[tauri::command]
async fn sftp_prepare_external_edit(
    server: ServerTarget,
    auth: Option<AuthRequest>,
    remote_path: String,
) -> std::result::Result<LocalEditFile, String> {
    blocking(move || {
        let session = ssh::connect_authenticated(&server, auth)?;
        sftp::prepare_external_edit(&session, &remote_path)
    })
    .await
}

#[tauri::command]
async fn local_edit_stamp(local_path: String) -> std::result::Result<LocalEditFile, String> {
    blocking(move || local_files::stamp(std::path::Path::new(&local_path))).await
}

#[tauri::command]
async fn open_local_edit(
    local_path: String,
    application_path: Option<String>,
) -> std::result::Result<(), String> {
    blocking(move || {
        local_files::open(
            std::path::Path::new(&local_path),
            application_path.as_deref(),
        )
    })
    .await
}

#[tauri::command]
async fn cleanup_local_edit(local_path: String) -> std::result::Result<(), String> {
    blocking(move || local_files::cleanup(std::path::Path::new(&local_path))).await
}

#[tauri::command]
async fn save_credential(
    server_id: String,
    auth: AuthRequest,
) -> std::result::Result<(), String> {
    blocking(move || ssh::store_credential(&server_id, &auth)).await
}

#[tauri::command]
async fn delete_credential(server_id: String) -> std::result::Result<(), String> {
    blocking(move || ssh::remove_credential(&server_id)).await
}

#[tauri::command]
async fn has_saved_credential(server_id: String) -> std::result::Result<bool, String> {
    blocking(move || Ok(ssh::credential_exists(&server_id))).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(terminal::TerminalManager::default())
        .setup(|_app| {
            #[cfg(any(target_os = "macos", target_os = "linux"))]
            {
                let _ = fix_path_env::fix();
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            probe_host,
            collect_metrics,
            collect_activity,
            list_services,
            control_service,
            run_command,
            terminal_connect,
            terminal_write,
            terminal_resize,
            terminal_disconnect,
            sftp_list,
            sftp_create_directory,
            sftp_remove,
            sftp_rename,
            sftp_upload,
            sftp_download,
            sftp_prepare_external_edit,
            local_edit_stamp,
            open_local_edit,
            cleanup_local_edit,
            save_credential,
            delete_credential,
            has_saved_credential,
        ])
        .run(tauri::generate_context!())
        .expect("error while running ServerDeck");
}
