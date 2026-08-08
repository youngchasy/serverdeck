import { CheckCircle2, CircleAlert, Info, X } from "lucide-react";
import type { ToastMessage } from "../types";

export function ToastStack({ messages, onDismiss }: { messages: ToastMessage[]; onDismiss: (id: string) => void }) {
  return (
    <div className="toast-stack" aria-live="polite">
      {messages.map((message) => {
        const Icon = message.tone === "success" ? CheckCircle2 : message.tone === "error" ? CircleAlert : Info;
        return (
          <div className={`toast toast-${message.tone}`} key={message.id}>
            <Icon size={18} />
            <div>
              <strong>{message.title}</strong>
              {message.description && <p>{message.description}</p>}
            </div>
            <button className="icon-button ghost" onClick={() => onDismiss(message.id)} aria-label="Закрыть">
              <X size={16} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
