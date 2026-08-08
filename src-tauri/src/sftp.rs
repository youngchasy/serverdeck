use std::{
    fs::File,
    io::{self, Write},
    path::{Path, PathBuf},
};

use anyhow::{bail, Context, Result};
use ssh2::{FileStat, RenameFlags, Session};

use crate::{
    local_files,
    models::{LocalEditFile, RemoteEntry},
};

const TYPE_MASK: u32 = 0o170000;
const TYPE_DIRECTORY: u32 = 0o040000;
const TYPE_SYMLINK: u32 = 0o120000;

pub fn list(session: &Session, path: &str) -> Result<Vec<RemoteEntry>> {
    validate_remote_path(path)?;
    let sftp = session.sftp().context("Не удалось открыть SFTP")?;
    let items = sftp
        .readdir(Path::new(path))
        .with_context(|| format!("Не удалось прочитать каталог {path}"))?;
    let mut result = Vec::new();
    for (entry_path, stat) in items {
        let Some(name) = entry_path.file_name().and_then(|value| value.to_str()) else {
            continue;
        };
        if name == "." {
            continue;
        }
        let mode = stat.perm.unwrap_or_default();
        let kind = match mode & TYPE_MASK {
            TYPE_DIRECTORY => "directory",
            TYPE_SYMLINK => "symlink",
            0o100000 => "file",
            _ => "other",
        };
        result.push(RemoteEntry {
            name: name.to_string(),
            path: path_to_string(&entry_path),
            kind: kind.to_string(),
            size: stat.size.unwrap_or_default(),
            modified_at: stat.mtime,
            permissions: mode_string(mode, kind),
        });
    }
    result.sort_by(|a, b| {
        let a_rank = if a.name == ".." { 0 } else if a.kind == "directory" { 1 } else { 2 };
        let b_rank = if b.name == ".." { 0 } else if b.kind == "directory" { 1 } else { 2 };
        a_rank
            .cmp(&b_rank)
            .then_with(|| a.name.to_ascii_lowercase().cmp(&b.name.to_ascii_lowercase()))
    });
    Ok(result)
}

pub fn create_directory(session: &Session, path: &str) -> Result<()> {
    validate_remote_path(path)?;
    session
        .sftp()
        .context("Не удалось открыть SFTP")?
        .mkdir(Path::new(path), 0o755)
        .with_context(|| format!("Не удалось создать каталог {path}"))
}

pub fn remove(session: &Session, path: &str, is_directory: bool) -> Result<()> {
    validate_remote_path(path)?;
    if path == "/" || path.ends_with("/..") || path == ".." {
        bail!("Удаление этого каталога запрещено");
    }
    let sftp = session.sftp().context("Не удалось открыть SFTP")?;
    if is_directory {
        sftp.rmdir(Path::new(path))
            .with_context(|| format!("Не удалось удалить каталог {path}; он должен быть пустым"))
    } else {
        sftp.unlink(Path::new(path))
            .with_context(|| format!("Не удалось удалить файл {path}"))
    }
}

pub fn rename(session: &Session, source: &str, target: &str) -> Result<()> {
    validate_remote_path(source)?;
    validate_remote_path(target)?;
    if source == "/" || source.ends_with("/..") {
        bail!("Переименование этого каталога запрещено");
    }
    session
        .sftp()
        .context("Не удалось открыть SFTP")?
        .rename(Path::new(source), Path::new(target), None)
        .with_context(|| format!("Не удалось переименовать {source}"))
}

pub fn upload(session: &Session, local_path: &str, remote_path: &str) -> Result<u64> {
    validate_remote_path(remote_path)?;
    let mut source = File::open(local_path)
        .with_context(|| format!("Не удалось открыть локальный файл {local_path}"))?;
    let sftp = session.sftp().context("Не удалось открыть SFTP")?;
    let target = Path::new(remote_path);
    let parent = target.parent().unwrap_or_else(|| Path::new("/"));
    let original_name = target.file_name().and_then(|value| value.to_str()).unwrap_or("file");
    let temporary = parent.join(format!(".{original_name}.serverdeck-{}.tmp", uuid::Uuid::new_v4()));
    let existing_mode = sftp.stat(target).ok().and_then(|stat| stat.perm);

    let copied = {
        let mut destination = sftp
            .create(&temporary)
            .with_context(|| format!("Не удалось создать временный файл {}", temporary.display()))?;
        let copied = io::copy(&mut source, &mut destination).context("Передача файла прервана")?;
        destination.flush().context("Не удалось завершить запись удалённого файла")?;
        copied
    };

    if let Some(perm) = existing_mode {
        let _ = sftp.setstat(&temporary, FileStat {
            size: None,
            uid: None,
            gid: None,
            perm: Some(perm & 0o7777),
            atime: None,
            mtime: None,
        });
    }

    let atomic_flags = RenameFlags::OVERWRITE | RenameFlags::ATOMIC;
    if let Err(atomic_error) = sftp.rename(&temporary, target, Some(atomic_flags)) {
        if let Err(overwrite_error) = sftp.rename(&temporary, target, Some(RenameFlags::OVERWRITE)) {
            let _ = sftp.unlink(&temporary);
            bail!(
                "Не удалось безопасно заменить {remote_path}: {overwrite_error} (atomic rename: {atomic_error})"
            );
        }
    }
    Ok(copied)
}

pub fn download(session: &Session, remote_path: &str, local_path: &str) -> Result<u64> {
    validate_remote_path(remote_path)?;
    let mut source = session
        .sftp()
        .context("Не удалось открыть SFTP")?
        .open(Path::new(remote_path))
        .with_context(|| format!("Не удалось открыть удалённый файл {remote_path}"))?;
    let mut destination = File::create(local_path)
        .with_context(|| format!("Не удалось создать локальный файл {local_path}"))?;
    io::copy(&mut source, &mut destination).context("Передача файла прервана")
}

pub fn prepare_external_edit(session: &Session, remote_path: &str) -> Result<LocalEditFile> {
    validate_remote_path(remote_path)?;
    let local_path = local_files::create_edit_path(remote_path)?;
    download(session, remote_path, &local_path.to_string_lossy())?;
    local_files::stamp(&local_path)
}

fn validate_remote_path(path: &str) -> Result<()> {
    if path.is_empty() || path.contains('\0') {
        bail!("Некорректный удалённый путь");
    }
    Ok(())
}

fn path_to_string(path: &Path) -> String {
    let value = path.to_string_lossy().replace('\\', "/");
    if value.starts_with('/') {
        value
    } else {
        format!("/{value}")
    }
}

fn mode_string(mode: u32, kind: &str) -> String {
    let mut result = String::with_capacity(10);
    result.push(match kind {
        "directory" => 'd',
        "symlink" => 'l',
        _ => '-',
    });
    for (read, write, execute) in [(0o400, 0o200, 0o100), (0o040, 0o020, 0o010), (0o004, 0o002, 0o001)] {
        result.push(if mode & read != 0 { 'r' } else { '-' });
        result.push(if mode & write != 0 { 'w' } else { '-' });
        result.push(if mode & execute != 0 { 'x' } else { '-' });
    }
    result
}

#[allow(dead_code)]
fn _stat_kind(stat: &FileStat) -> &'static str {
    match stat.perm.unwrap_or_default() & TYPE_MASK {
        TYPE_DIRECTORY => "directory",
        TYPE_SYMLINK => "symlink",
        0o100000 => "file",
        _ => "other",
    }
}

#[allow(dead_code)]
fn _parent(path: &str) -> PathBuf {
    Path::new(path)
        .parent()
        .map(Path::to_path_buf)
        .unwrap_or_else(|| PathBuf::from("/"))
}
