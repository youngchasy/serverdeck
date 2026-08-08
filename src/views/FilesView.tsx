import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronRight,
  CircleCheck,
  CircleX,
  Clock3,
  Download,
  File,
  FileArchive,
  FileCode2,
  FileJson,
  FilePenLine,
  FileText,
  Folder,
  FolderOpen,
  HardDrive,
  LoaderCircle,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X
} from "lucide-react";
import { ConnectionCard } from "../components/ConnectionCard";
import {
  chooseDownloadPath,
  chooseUploadFile,
  createRemoteDirectory,
  downloadRemoteFile,
  listRemoteDirectory,
  listenFileDrop,
  removeRemoteEntry,
  renameRemoteEntry,
  saveCredential,
  uploadRemoteFile
} from "../lib/bridge";
import { errorMessage, formatBytes, formatDateTime, joinRemotePath, parentRemotePath, uniqueId } from "../lib/utils";
import type { AuthRequest, ExternalEditSession, RemoteEntry, ServerProfile, TransferItem } from "../types";

interface FilesViewProps {
  server: ServerProfile;
  initialAuth: AuthRequest;
  onAuthChange: (auth: AuthRequest) => void;
  confirmDangerousActions: boolean;
  onNotify: (title: string, description?: string, tone?: "success" | "error" | "info") => void;
  externalEdits: ExternalEditSession[];
  onOpenExternal: (entry: RemoteEntry, openAs: boolean) => Promise<void>;
  onCloseExternal: (id: string) => void;
}

function EntryIcon({ entry }: { entry: RemoteEntry }) {
  if (entry.kind === "directory") return <Folder size={19} fill="currentColor" />;
  const extension = entry.name.split(".").pop()?.toLowerCase();
  if (["zip", "gz", "tar", "7z"].includes(extension ?? "")) return <FileArchive size={19} />;
  if (["js", "ts", "tsx", "py", "rs", "sh", "html", "css"].includes(extension ?? "")) return <FileCode2 size={19} />;
  if (["json", "yml", "yaml", "toml"].includes(extension ?? "")) return <FileJson size={19} />;
  if (["txt", "log", "md", "conf"].includes(extension ?? "")) return <FileText size={19} />;
  return <File size={19} />;
}

export function FilesView({
  server,
  initialAuth,
  onAuthChange,
  confirmDangerousActions,
  onNotify,
  externalEdits,
  onOpenExternal,
  onCloseExternal
}: FilesViewProps) {
  const [path, setPath] = useState("/");
  const [entries, setEntries] = useState<RemoteEntry[]>([]);
  const [selected, setSelected] = useState<RemoteEntry | null>(null);
  const [auth, setAuth] = useState(initialAuth);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"name" | "size" | "date">("name");
  const [dropActive, setDropActive] = useState(false);
  const [transfers, setTransfers] = useState<TransferItem[]>([]);
  const [transferBusy, setTransferBusy] = useState(false);
  const transferRunningRef = useRef(false);

  const load = async (nextPath = path, nextAuth = auth) => {
    setLoading(true);
    setError("");
    try {
      const result = await listRemoteDirectory(server, nextAuth, nextPath);
      setEntries(result);
      setPath(nextPath);
      setSelected(null);
      setReady(true);
    } catch (reason) {
      setError(errorMessage(reason));
      setReady(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setPath("/");
    setAuth(initialAuth);
    setReady(false);
    setTransfers([]);
    void load("/", initialAuth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [server.id]);

  const visibleEntries = useMemo(() => {
    const query = search.trim().toLowerCase();
    return [...entries]
      .filter((entry) => !query || entry.name.toLowerCase().includes(query))
      .sort((a, b) => {
        if (a.name === "..") return -1;
        if (b.name === "..") return 1;
        if (a.kind === "directory" && b.kind !== "directory") return -1;
        if (b.kind === "directory" && a.kind !== "directory") return 1;
        if (sort === "size") return b.size - a.size;
        if (sort === "date") return (b.modifiedAt ?? 0) - (a.modifiedAt ?? 0);
        return a.name.localeCompare(b.name, "ru");
      });
  }, [entries, search, sort]);

  const connect = async (nextAuth: AuthRequest, remember: boolean) => {
    setAuth(nextAuth);
    onAuthChange(nextAuth);
    if (remember) await saveCredential(server.id, nextAuth);
    await load(path, nextAuth);
  };

  const enter = (entry: RemoteEntry) => {
    if (entry.kind === "directory") void load(entry.name === ".." ? parentRemotePath(path) : entry.path);
    else if (entry.kind === "file") void onOpenExternal(entry, false);
    else setSelected(entry);
  };

  const createFolder = async () => {
    const name = window.prompt("Название новой папки");
    if (!name?.trim()) return;
    try {
      await createRemoteDirectory(server, auth, path, name.trim());
      await load();
      onNotify("Папка создана", joinRemotePath(path, name.trim()), "success");
    } catch (reason) {
      onNotify("Не удалось создать папку", errorMessage(reason), "error");
    }
  };

  const rename = async () => {
    if (!selected || selected.name === "..") return;
    const nextName = window.prompt("Новое имя", selected.name);
    if (!nextName?.trim() || nextName === selected.name) return;
    try {
      await renameRemoteEntry(server, auth, selected.path, joinRemotePath(path, nextName.trim()));
      await load();
      onNotify("Объект переименован", nextName.trim(), "success");
    } catch (reason) {
      onNotify("Не удалось переименовать", errorMessage(reason), "error");
    }
  };

  const remove = async () => {
    if (!selected || selected.name === "..") return;
    if (confirmDangerousActions && !window.confirm(`Удалить ${selected.path}? Это действие нельзя отменить.`)) return;
    try {
      await removeRemoteEntry(server, auth, selected);
      await load();
      onNotify("Удалено", selected.path, "success");
    } catch (reason) {
      onNotify("Не удалось удалить", errorMessage(reason), "error");
    }
  };

  const updateTransfer = (id: string, patch: Partial<TransferItem>) => {
    setTransfers((items) => items.map((item) => item.id === id ? { ...item, ...patch } : item));
  };

  const enqueueUploads = async (localPaths: string[]) => {
    const uniquePaths = [...new Set(localPaths.filter(Boolean))];
    setDropActive(false);
    if (!ready || !uniquePaths.length) return;
    if (transferRunningRef.current) {
      onNotify("Передача уже выполняется", "Дождитесь завершения текущей очереди и повторите перетаскивание.", "info");
      return;
    }
    transferRunningRef.current = true;
    setTransferBusy(true);
    const queued: TransferItem[] = uniquePaths.map((localPath) => {
      const fileName = localPath.split(/[\\/]/).pop() || "upload.bin";
      return {
        id: uniqueId("transfer"),
        localPath,
        remotePath: joinRemotePath(path, fileName),
        fileName,
        status: "queued"
      };
    });
    setTransfers((items) => [...queued, ...items].slice(0, 40));

    let uploaded = 0;
    try {
      const reservedNames = new Set(entries.map((entry) => entry.name));
      for (const item of queued) {
        const conflict = reservedNames.has(item.fileName);
        const conflictEntry = entries.find((entry) => entry.name === item.fileName);
        if (conflictEntry?.kind === "directory") {
          updateTransfer(item.id, { status: "failed", error: "На сервере уже есть папка с таким именем" });
          continue;
        }
        if (conflict && !window.confirm(`Файл «${item.fileName}» уже существует. Заменить его?`)) {
          updateTransfer(item.id, { status: "skipped" });
          continue;
        }
        updateTransfer(item.id, { status: "uploading", error: undefined });
        try {
          await uploadRemoteFile(server, auth, item.localPath, item.remotePath);
          reservedNames.add(item.fileName);
          uploaded += 1;
          updateTransfer(item.id, { status: "completed" });
        } catch (reason) {
          updateTransfer(item.id, { status: "failed", error: errorMessage(reason) });
        }
      }
      await load(path, auth);
      if (uploaded) onNotify("Передача завершена", `Загружено файлов: ${uploaded}`, "success");
    } finally {
      transferRunningRef.current = false;
      setTransferBusy(false);
    }
  };

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void listenFileDrop(
      (paths) => { if (ready && paths.length) setDropActive(true); },
      (paths) => { if (!disposed) void enqueueUploads(paths); },
      () => setDropActive(false)
    ).then((cleanup) => {
      if (disposed) cleanup(); else unlisten = cleanup;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
    // Listener is refreshed when the remote folder or authentication changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [server.id, ready, path, auth, entries]);

  const uploadFile = async () => {
    const localPath = await chooseUploadFile();
    if (localPath) await enqueueUploads([localPath]);
  };

  const downloadFile = async () => {
    if (!selected || selected.kind === "directory") return;
    const localPath = await chooseDownloadPath(selected.name);
    if (!localPath) return;
    try {
      await downloadRemoteFile(server, auth, selected.path, localPath);
      onNotify("Файл скачан", localPath, "success");
    } catch (reason) {
      onNotify("Ошибка скачивания", errorMessage(reason), "error");
    }
  };

  const openSelected = async (openAs = false) => {
    if (!selected || selected.kind !== "file") return;
    await onOpenExternal(selected, openAs);
  };

  const breadcrumbs = path.split("/").filter(Boolean);
  const selectedEdit = selected ? externalEdits.find((item) => item.remotePath === selected.path) : undefined;
  const activeTransfers = transfers.filter((item) => item.status === "queued" || item.status === "uploading").length;

  return (
    <div className="page files-page">
      <section className={`file-manager card${dropActive ? " drop-active" : ""}`}>
        <header className="file-toolbar">
          <div className="file-actions-primary">
            <button className="button primary" onClick={uploadFile} disabled={transferBusy}><Upload size={17} />Загрузить</button>
            <button className="button secondary" onClick={createFolder}><Plus size={17} />Новая папка</button>
            <button className="button secondary" disabled={!selected || selected.kind !== "file"} onClick={() => openSelected(false)}><FilePenLine size={17} />Открыть</button>
            <button className="button secondary" disabled={!selected || selected.kind !== "file"} onClick={() => openSelected(true)}>Открыть как…</button>
          </div>
          <div className="file-actions-secondary">
            <button className="icon-button" disabled={!selected || selected.name === ".."} onClick={rename} title="Переименовать"><Pencil size={17} /></button>
            <button className="icon-button" disabled={!selected || selected.kind === "directory"} onClick={downloadFile} title="Скачать"><Download size={17} /></button>
            <button className="icon-button danger-icon" disabled={!selected || selected.name === ".."} onClick={remove} title="Удалить"><Trash2 size={17} /></button>
            <button className="icon-button" onClick={() => load()} title="Обновить"><RefreshCw size={17} className={loading ? "spin" : ""} /></button>
          </div>
        </header>

        <div className="file-location-row">
          <div className="breadcrumbs"><button onClick={() => load("/")}><HardDrive size={16} /></button>{breadcrumbs.map((crumb, index) => { const crumbPath = `/${breadcrumbs.slice(0, index + 1).join("/")}`; return <span key={crumbPath}><ChevronRight size={14} /><button onClick={() => load(crumbPath)}>{crumb}</button></span>; })}</div>
          <label className="file-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Поиск в папке" /></label>
        </div>

        {(transfers.length > 0 || externalEdits.length > 0) && (
          <div className="file-operations-strip">
            <div className="operation-summary"><Upload size={14} /><span>Передачи: {activeTransfers || "нет активных"}</span></div>
            <div className="operation-chips">
              {transfers.slice(0, 4).map((item) => (
                <span className={`operation-chip status-${item.status}`} key={item.id} title={item.error}>
                  {item.status === "uploading" ? <LoaderCircle className="spin" size={12} /> : item.status === "completed" ? <CircleCheck size={12} /> : item.status === "failed" ? <CircleX size={12} /> : <Clock3 size={12} />}
                  {item.fileName}
                  {item.status === "failed" && <button onClick={() => enqueueUploads([item.localPath])} title="Повторить"><RotateCcw size={11} /></button>}
                </span>
              ))}
              {externalEdits.map((item) => (
                <span className={`operation-chip edit-session status-${item.state}`} key={item.id} title={item.error ?? item.remotePath}>
                  {item.state === "saving" ? <LoaderCircle className="spin" size={12} /> : <FilePenLine size={12} />}
                  {item.fileName}
                  <button onClick={() => onCloseExternal(item.id)} title="Закрыть отслеживание"><X size={11} /></button>
                </span>
              ))}
            </div>
            {transfers.some((item) => item.status !== "uploading" && item.status !== "queued") && <button className="text-button" onClick={() => setTransfers((items) => items.filter((item) => item.status === "uploading" || item.status === "queued"))}>Очистить завершённые</button>}
          </div>
        )}

        <div className="file-content">
          <div className="file-table-wrap">
            <div className="file-table-head"><button onClick={() => setSort("name")}>Имя {sort === "name" && "↑"}</button><button onClick={() => setSort("size")}>Размер {sort === "size" && "↓"}</button><span>Права</span><button onClick={() => setSort("date")}>Изменён {sort === "date" && "↓"}</button></div>
            {ready && visibleEntries.map((entry) => (
              <button className={`file-row${selected?.path === entry.path ? " selected" : ""}`} key={`${entry.path}-${entry.name}`} onClick={() => setSelected(entry)} onDoubleClick={() => enter(entry)}>
                <span className={`file-name kind-${entry.kind}`}><EntryIcon entry={entry} /><span><strong>{entry.name}</strong>{entry.kind === "symlink" && <small>символическая ссылка</small>}</span></span>
                <span>{entry.kind === "directory" ? "—" : formatBytes(entry.size)}</span><code>{entry.permissions}</code><time>{entry.modifiedAt ? formatDateTime(entry.modifiedAt) : "—"}</time>
              </button>
            ))}
            {ready && visibleEntries.length === 0 && <div className="file-empty"><FolderOpen size={30} /><strong>Папка пуста</strong><span>или ничего не найдено</span></div>}
            {loading && <div className="file-loading"><LoaderCircle className="spin" size={24} />Читаем каталог…</div>}
            {!ready && !loading && <div className="file-connect-layer"><ConnectionCard server={server} auth={auth} onConnect={connect} title="Открыть SFTP" description="Подключитесь, чтобы безопасно просматривать и переносить файлы." />{error && <p className="form-error">{error}</p>}</div>}
            {dropActive && <div className="file-drop-overlay"><Upload size={36} /><strong>Отпустите файлы для загрузки</strong><span>Совпадающие имена будут заменены только после подтверждения</span></div>}
          </div>

          <aside className="file-inspector">
            {selected ? <><div className={`inspector-icon kind-${selected.kind}`}><EntryIcon entry={selected} /></div><h3>{selected.name}</h3><span className="inspector-path">{selected.path}</span>{selectedEdit && <span className={`edit-status status-${selectedEdit.state}`}><FilePenLine size={13} />{selectedEdit.state === "saving" ? "Сохраняется" : selectedEdit.state === "error" ? "Ошибка синхронизации" : "Изменения отслеживаются"}</span>}<dl><div><dt>Тип</dt><dd>{selected.kind === "directory" ? "Папка" : selected.kind === "symlink" ? "Ссылка" : "Файл"}</dd></div><div><dt>Размер</dt><dd>{formatBytes(selected.size)}</dd></div><div><dt>Права</dt><dd><code>{selected.permissions}</code></dd></div><div><dt>Изменён</dt><dd>{selected.modifiedAt ? formatDateTime(selected.modifiedAt) : "—"}</dd></div></dl>{selected.kind === "directory" ? <button className="button secondary full" onClick={() => enter(selected)}><FolderOpen size={16} />Открыть</button> : selected.kind === "file" && <div className="inspector-actions"><button className="button primary full" onClick={() => openSelected(false)}><FilePenLine size={16} />Открыть</button><button className="button secondary full" onClick={() => openSelected(true)}>Открыть как…</button></div>}</> : <div className="inspector-empty"><FolderOpen size={28} /><strong>Свойства</strong><span>Выберите файл или папку</span></div>}
          </aside>
        </div>
        <footer className="file-statusbar"><span>{entries.length} объектов</span><span>SFTP · {server.host}</span><span>Перетащите файлы сюда · двойной клик открывает файл или папку</span></footer>
      </section>
    </div>
  );
}
