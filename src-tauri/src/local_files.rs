use std::{
    fs,
    path::{Path, PathBuf},
    process::Command,
    time::UNIX_EPOCH,
};

use anyhow::{bail, Context, Result};

use crate::models::LocalEditFile;

pub fn edit_root() -> Result<PathBuf> {
    let root = std::env::temp_dir().join("serverdeck").join("edit");
    fs::create_dir_all(&root).context("Не удалось создать каталог временных файлов")?;
    Ok(root)
}

pub fn create_edit_path(remote_path: &str) -> Result<PathBuf> {
    let root = edit_root()?;
    let directory = root.join(uuid::Uuid::new_v4().to_string());
    fs::create_dir_all(&directory).context("Не удалось подготовить временный файл")?;
    Ok(directory.join(safe_file_name(remote_path)))
}

pub fn stamp(path: &Path) -> Result<LocalEditFile> {
    let safe_path = validated_edit_path(path)?;
    let metadata = fs::metadata(&safe_path)
        .with_context(|| format!("Временный файл {} больше недоступен", safe_path.display()))?;
    if !metadata.is_file() {
        bail!("Открытый объект больше не является файлом");
    }
    let modified_at = metadata
        .modified()
        .ok()
        .and_then(|value| value.duration_since(UNIX_EPOCH).ok())
        .map(|value| value.as_millis())
        .unwrap_or_default();
    Ok(LocalEditFile {
        local_path: safe_path.to_string_lossy().into_owned(),
        size: metadata.len(),
        modified_at,
    })
}

pub fn open(path: &Path, application: Option<&str>) -> Result<()> {
    let safe_path = validated_edit_path(path)?;
    let mut command = if let Some(application) = application.filter(|value| !value.trim().is_empty()) {
        let application = PathBuf::from(application);
        if !application.exists() {
            bail!("Выбранное приложение не найдено");
        }
        #[cfg(target_os = "macos")]
        {
            let mut command = Command::new("open");
            command.arg("-a").arg(application).arg(&safe_path);
            command
        }
        #[cfg(not(target_os = "macos"))]
        {
            let mut command = Command::new(application);
            command.arg(&safe_path);
            command
        }
    } else {
        default_open_command(&safe_path)
    };
    command
        .spawn()
        .context("Операционная система не смогла открыть файл")?;
    Ok(())
}

pub fn cleanup(path: &Path) -> Result<()> {
    let safe_path = validated_edit_path(path)?;
    let root = edit_root()?.canonicalize().context("Не удалось открыть временный каталог")?;
    let parent = safe_path
        .parent()
        .context("Некорректный путь временного файла")?;
    if parent.parent() == Some(root.as_path()) {
        fs::remove_dir_all(parent).context("Не удалось удалить временную копию")?;
    } else {
        fs::remove_file(&safe_path).context("Не удалось удалить временную копию")?;
    }
    Ok(())
}

fn validated_edit_path(path: &Path) -> Result<PathBuf> {
    let root = edit_root()?.canonicalize().context("Не удалось открыть временный каталог")?;
    let canonical = path
        .canonicalize()
        .with_context(|| format!("Временный файл {} не найден", path.display()))?;
    if !canonical.starts_with(&root) {
        bail!("Доступ разрешён только к временным копиям ServerDeck");
    }
    Ok(canonical)
}

fn safe_file_name(remote_path: &str) -> String {
    let original = remote_path
        .rsplit('/')
        .find(|part| !part.is_empty())
        .unwrap_or("remote-file");
    let cleaned: String = original
        .chars()
        .map(|character| {
            if character.is_control() || matches!(character, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') {
                '_'
            } else {
                character
            }
        })
        .collect();
    if cleaned
        .trim_matches(|character| character == '.' || character == ' ')
        .is_empty()
    {
        "remote-file".to_string()
    } else {
        cleaned
    }
}

#[cfg(target_os = "windows")]
fn default_open_command(path: &Path) -> Command {
    let mut command = Command::new("rundll32.exe");
    command.arg("url.dll,FileProtocolHandler").arg(path);
    command
}

#[cfg(target_os = "macos")]
fn default_open_command(path: &Path) -> Command {
    let mut command = Command::new("open");
    command.arg(path);
    command
}

#[cfg(all(unix, not(target_os = "macos")))]
fn default_open_command(path: &Path) -> Command {
    let mut command = Command::new("xdg-open");
    command.arg(path);
    command
}
