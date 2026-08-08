import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open, save } from "@tauri-apps/plugin-dialog";
import type {
  ActivityEvent,
  AuthRequest,
  CommandResult,
  HostProbe,
  LocalEditFile,
  RemoteEntry,
  ServerMetrics,
  ServerProfile,
  ServiceInfo
} from "../types";
import { joinRemotePath, targetFromServer, uniqueId } from "./utils";

export const isTauri = (): boolean => typeof window !== "undefined" && Boolean(window.__TAURI_INTERNALS__);

function requireTauri(): void {
  if (!isTauri()) {
    throw new Error("Эта операция доступна только в нативном приложении ServerDeck.");
  }
}

export async function setInterfaceScale(percent: number): Promise<void> {
  const factor = Math.min(1.5, Math.max(0.75, percent / 100));
  if (!isTauri()) {
    document.documentElement.style.setProperty("zoom", String(factor));
    return;
  }
  document.documentElement.style.removeProperty("zoom");
  await getCurrentWebview().setZoom(factor);
}

export async function probeHost(server: ServerProfile): Promise<HostProbe> {
  requireTauri();
  return invoke<HostProbe>("probe_host", { server: targetFromServer(server) });
}

export async function collectMetrics(server: ServerProfile, auth?: AuthRequest): Promise<ServerMetrics> {
  requireTauri();
  return invoke<ServerMetrics>("collect_metrics", { server: targetFromServer(server), auth });
}

export async function collectActivity(server: ServerProfile, auth?: AuthRequest, sinceHours = 24): Promise<ActivityEvent[]> {
  requireTauri();
  return invoke<ActivityEvent[]>("collect_activity", {
    server: targetFromServer(server),
    auth,
    sinceHours
  });
}

export async function listServices(server: ServerProfile, auth?: AuthRequest): Promise<ServiceInfo[]> {
  requireTauri();
  return invoke<ServiceInfo[]>("list_services", { server: targetFromServer(server), auth });
}

export async function controlService(
  server: ServerProfile,
  auth: AuthRequest | undefined,
  serviceName: string,
  action: "start" | "stop" | "restart"
): Promise<CommandResult> {
  requireTauri();
  return invoke<CommandResult>("control_service", {
    server: targetFromServer(server),
    auth,
    serviceName,
    action
  });
}

export async function runCommand(server: ServerProfile, auth: AuthRequest | undefined, command: string): Promise<CommandResult> {
  requireTauri();
  return invoke<CommandResult>("run_command", { server: targetFromServer(server), auth, command });
}

export async function connectTerminal(
  sessionId: string,
  server: ServerProfile,
  auth: AuthRequest | undefined,
  cols: number,
  rows: number
): Promise<void> {
  requireTauri();
  await invoke("terminal_connect", {
    sessionId,
    server: targetFromServer(server),
    auth,
    cols,
    rows
  });
}

export async function writeTerminal(sessionId: string, data: string): Promise<void> {
  if (!isTauri()) return;
  await invoke("terminal_write", { sessionId, data });
}

export async function resizeTerminal(sessionId: string, cols: number, rows: number): Promise<void> {
  if (!isTauri()) return;
  await invoke("terminal_resize", { sessionId, cols, rows });
}

export async function disconnectTerminal(sessionId: string): Promise<void> {
  if (!isTauri()) return;
  await invoke("terminal_disconnect", { sessionId });
}

interface TerminalPayload {
  sessionId: string;
  data: string;
}

interface TerminalExitPayload {
  sessionId: string;
  reason?: string;
}

export async function listenTerminal(
  sessionId: string,
  onOutput: (data: string) => void,
  onExit: (reason?: string) => void
): Promise<UnlistenFn> {
  if (!isTauri()) return () => undefined;
  const unlistenOutput = await listen<TerminalPayload>("terminal-output", ({ payload }) => {
    if (payload.sessionId === sessionId) onOutput(payload.data);
  });
  const unlistenExit = await listen<TerminalExitPayload>("terminal-exit", ({ payload }) => {
    if (payload.sessionId === sessionId) onExit(payload.reason);
  });
  return () => {
    unlistenOutput();
    unlistenExit();
  };
}

export async function listRemoteDirectory(
  server: ServerProfile,
  auth: AuthRequest | undefined,
  path: string
): Promise<RemoteEntry[]> {
  requireTauri();
  return invoke<RemoteEntry[]>("sftp_list", { server: targetFromServer(server), auth, path });
}

export async function createRemoteDirectory(
  server: ServerProfile,
  auth: AuthRequest | undefined,
  parent: string,
  name: string
): Promise<void> {
  requireTauri();
  await invoke("sftp_create_directory", {
    server: targetFromServer(server),
    auth,
    path: joinRemotePath(parent, name)
  });
}

export async function removeRemoteEntry(
  server: ServerProfile,
  auth: AuthRequest | undefined,
  entry: RemoteEntry
): Promise<void> {
  requireTauri();
  await invoke("sftp_remove", {
    server: targetFromServer(server),
    auth,
    path: entry.path,
    isDirectory: entry.kind === "directory"
  });
}

export async function renameRemoteEntry(
  server: ServerProfile,
  auth: AuthRequest | undefined,
  sourcePath: string,
  targetPath: string
): Promise<void> {
  requireTauri();
  await invoke("sftp_rename", { server: targetFromServer(server), auth, sourcePath, targetPath });
}

export async function chooseUploadFile(): Promise<string | null> {
  if (!isTauri()) return null;
  const selected = await open({ multiple: false, directory: false });
  return typeof selected === "string" ? selected : null;
}

export async function chooseDownloadPath(fileName: string): Promise<string | null> {
  if (!isTauri()) return null;
  return save({ defaultPath: fileName });
}

export async function uploadRemoteFile(
  server: ServerProfile,
  auth: AuthRequest | undefined,
  localPath: string,
  remotePath: string
): Promise<void> {
  requireTauri();
  await invoke("sftp_upload", { server: targetFromServer(server), auth, localPath, remotePath });
}

export async function downloadRemoteFile(
  server: ServerProfile,
  auth: AuthRequest | undefined,
  remotePath: string,
  localPath: string
): Promise<void> {
  requireTauri();
  await invoke("sftp_download", { server: targetFromServer(server), auth, remotePath, localPath });
}

export async function prepareExternalEdit(
  server: ServerProfile,
  auth: AuthRequest | undefined,
  remotePath: string
): Promise<LocalEditFile> {
  requireTauri();
  return invoke<LocalEditFile>("sftp_prepare_external_edit", {
    server: targetFromServer(server),
    auth,
    remotePath
  });
}

export async function getLocalEditStamp(localPath: string): Promise<LocalEditFile> {
  requireTauri();
  return invoke<LocalEditFile>("local_edit_stamp", { localPath });
}

export async function openLocalEdit(localPath: string, applicationPath?: string): Promise<void> {
  requireTauri();
  await invoke("open_local_edit", { localPath, applicationPath });
}

export async function cleanupLocalEdit(localPath: string): Promise<void> {
  if (!isTauri()) return;
  await invoke("cleanup_local_edit", { localPath });
}

export async function chooseApplicationPath(): Promise<string | null> {
  if (!isTauri()) return null;
  const selected = await open({
    multiple: false,
    directory: false,
    title: "Выберите программу для открытия файла"
  });
  return typeof selected === "string" ? selected : null;
}

export async function listenFileDrop(
  onEnter: (paths: string[]) => void,
  onDrop: (paths: string[]) => void,
  onLeave: () => void
): Promise<UnlistenFn> {
  if (!isTauri()) return () => undefined;
  return getCurrentWebview().onDragDropEvent(({ payload }) => {
    if (payload.type === "enter") onEnter(payload.paths);
    else if (payload.type === "drop") onDrop(payload.paths);
    else if (payload.type === "leave") onLeave();
  });
}

export async function saveCredential(serverId: string, auth: AuthRequest): Promise<void> {
  requireTauri();
  await invoke("save_credential", { serverId, auth });
}

export async function deleteCredential(serverId: string): Promise<void> {
  requireTauri();
  await invoke("delete_credential", { serverId });
}

export async function hasSavedCredential(serverId: string): Promise<boolean> {
  if (!isTauri()) return false;
  return invoke<boolean>("has_saved_credential", { serverId });
}

export function createSessionId(): string {
  return uniqueId("term");
}
