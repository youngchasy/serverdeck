import type { ConnectionStatus } from "../types";

export function StatusDot({ status, pulse = false }: { status: ConnectionStatus; pulse?: boolean }) {
  return <span className={`status-dot status-${status}${pulse ? " is-pulsing" : ""}`} aria-label={status} />;
}
