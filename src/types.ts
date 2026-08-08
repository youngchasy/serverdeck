export type ThemeMode = "dark" | "light" | "system";
export type ViewId = "fleet" | "overview" | "terminal" | "files" | "activity" | "services" | "settings";
export type AuthMethod = "agent" | "password" | "key";
export type ConnectionStatus = "online" | "warning" | "offline" | "connecting" | "unknown";

export interface ServerProfile {
  id: string;
  name: string;
  group: string;
  host: string;
  port: number;
  username: string;
  authMethod: AuthMethod;
  privateKeyPath?: string;
  fingerprint?: string;
  accent: string;
  tags: string[];
  favorite: boolean;
}

export interface AuthRequest {
  method: AuthMethod;
  password?: string;
  privateKeyPath?: string;
  passphrase?: string;
}

export interface ServerTarget {
  id: string;
  host: string;
  port: number;
  username: string;
  fingerprint?: string;
}

export interface ServerMetrics {
  timestamp: number;
  hostname: string;
  osName: string;
  kernel: string;
  architecture: string;
  cpuPercent: number;
  cpuCores: number;
  memoryUsed: number;
  memoryTotal: number;
  swapUsed: number;
  swapTotal: number;
  diskUsed: number;
  diskTotal: number;
  load1: number;
  load5: number;
  load15: number;
  uptimeSeconds: number;
  networkRx: number;
  networkTx: number;
  processCount: number;
  pendingUpdates: number;
  rebootRequired: boolean;
}

export interface MetricsPoint {
  timestamp: number;
  cpu: number;
  memory: number;
  load: number;
  network: number;
}

export type ActivityKind = "success" | "failure" | "invalid-user" | "sudo" | "blocked";

export interface ActivityEvent {
  id: string;
  timestamp: number;
  kind: ActivityKind;
  user: string;
  sourceIp?: string;
  authMethod?: string;
  message: string;
  serverId: string;
  port?: number;
}

export interface RemoteEntry {
  name: string;
  path: string;
  kind: "directory" | "file" | "symlink" | "other";
  size: number;
  modifiedAt?: number;
  permissions: string;
}

export interface LocalEditFile {
  localPath: string;
  size: number;
  modifiedAt: number;
}

export interface ExternalEditSession extends LocalEditFile {
  id: string;
  serverId: string;
  remotePath: string;
  fileName: string;
  state: "watching" | "prompting" | "saving" | "error";
  error?: string;
}

export type TransferStatus = "queued" | "uploading" | "completed" | "failed" | "skipped";

export interface TransferItem {
  id: string;
  localPath: string;
  remotePath: string;
  fileName: string;
  status: TransferStatus;
  error?: string;
}

export type ServiceState = "running" | "stopped" | "failed" | "activating" | "unknown";

export interface ServiceInfo {
  name: string;
  description: string;
  state: ServiceState;
  subState: string;
  enabled?: boolean;
}

export interface HostProbe {
  latencyMs: number;
  fingerprint: string;
  algorithm: string;
  banner?: string;
}

export interface CommandResult {
  stdout: string;
  stderr: string;
  exitStatus: number;
}

export interface AppSettings {
  theme: ThemeMode;
  interfaceScale: number;
  pollingSeconds: number;
  maskIpAddresses: boolean;
  confirmDangerousActions: boolean;
  terminalFontSize: number;
  compactSidebar: boolean;
  notificationsEnabled: boolean;
  alertCpuPercent: number;
  alertMemoryPercent: number;
  alertDiskPercent: number;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone: "success" | "error" | "info";
}

export interface NotificationRecord extends ToastMessage {
  timestamp: number;
  read: boolean;
}
