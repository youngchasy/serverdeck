import type { AppSettings } from "../types";

export const defaultSettings: AppSettings = {
  theme: "dark",
  interfaceScale: 100,
  pollingSeconds: 15,
  maskIpAddresses: true,
  confirmDangerousActions: true,
  terminalFontSize: 14,
  compactSidebar: false,
  notificationsEnabled: true,
  alertCpuPercent: 85,
  alertMemoryPercent: 90,
  alertDiskPercent: 90,
  quietHoursEnabled: false,
  quietHoursStart: "22:00",
  quietHoursEnd: "08:00"
};
