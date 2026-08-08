import type { ServerProfile, ServerTarget } from "../types";

export const clamp = (value: number, min = 0, max = 100) => Math.min(max, Math.max(min, value));

export function formatBytes(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 Б";
  const units = ["Б", "КБ", "МБ", "ГБ", "ТБ", "ПБ"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : decimals)} ${units[index]}`;
}

export function formatRate(bytes: number): string {
  return `${formatBytes(bytes)}/с`;
}

export function formatUptime(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days} д ${hours} ч`;
  if (hours > 0) return `${hours} ч ${minutes} мин`;
  return `${minutes} мин`;
}

export function formatRelativeTime(timestamp: number): string {
  const diff = Math.max(0, Date.now() - timestamp);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "только что";
  if (minutes < 60) return `${minutes} мин назад`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ч назад`;
  const days = Math.floor(hours / 24);
  return `${days} д назад`;
}

export function formatDateTime(timestamp: number): string {
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  }).format(timestamp);
}

export function formatPercent(value: number): string {
  return `${Math.round(clamp(value))}%`;
}

export function maskIp(ip?: string): string {
  if (!ip) return "—";
  if (ip.includes(":")) {
    const parts = ip.split(":");
    return `${parts.slice(0, 2).join(":")}:••••:••••`;
  }
  const parts = ip.split(".");
  return parts.length === 4 ? `${parts[0]}.${parts[1]}.•••.•••` : "•••.•••.•••.•••";
}

export function targetFromServer(server: ServerProfile): ServerTarget {
  return {
    id: server.id,
    host: server.host,
    port: server.port,
    username: server.username,
    fingerprint: server.fingerprint
  };
}

export function uniqueId(prefix = "id"): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function initials(value: string): string {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function joinRemotePath(parent: string, child: string): string {
  const normalizedParent = parent === "/" ? "" : parent.replace(/\/$/, "");
  return `${normalizedParent}/${child}`.replace(/\/{2,}/g, "/");
}

export function parentRemotePath(path: string): string {
  if (path === "/") return "/";
  const chunks = path.split("/").filter(Boolean);
  chunks.pop();
  return chunks.length ? `/${chunks.join("/")}` : "/";
}

export function hostLabel(server: ServerProfile): string {
  return `${server.username}@${server.host}${server.port === 22 ? "" : `:${server.port}`}`;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  try {
    return JSON.stringify(error);
  } catch {
    return "Неизвестная ошибка";
  }
}
