import { FilePenLine, LoaderCircle, Upload, X } from "lucide-react";

interface ExternalEditPromptProps {
  open: boolean;
  fileName: string;
  remotePath: string;
  busy: boolean;
  onDecision: (save: boolean) => void;
}

export function ExternalEditPrompt({ open, fileName, remotePath, busy, onDecision }: ExternalEditPromptProps) {
  if (!open) return null;
  return (
    <div className="modal-backdrop external-edit-backdrop" role="presentation">
      <section className="modal external-edit-prompt" role="dialog" aria-modal="true" aria-labelledby="external-edit-title">
        <header className="modal-header">
          <div className="modal-title-wrap">
            <span className="modal-icon"><FilePenLine size={20} /></span>
            <div><span className="eyebrow">ВНЕШНЕЕ РЕДАКТИРОВАНИЕ</span><h2 id="external-edit-title">Сохранить изменения?</h2></div>
          </div>
        </header>
        <div className="external-edit-prompt-body">
          <strong>{fileName}</strong>
          <code>{remotePath}</code>
          <p>Локальная копия была изменена во внешней программе. Отправить новую версию обратно на сервер?</p>
          <span>Перед заменой файл полностью загружается во временное имя, поэтому незавершённая передача не повредит исходную версию.</span>
        </div>
        <footer className="modal-footer">
          <button className="button secondary" disabled={busy} onClick={() => onDecision(false)}><X size={16} />Нет, не сохранять</button>
          <button className="button primary" disabled={busy} onClick={() => onDecision(true)}>{busy ? <LoaderCircle className="spin" size={16} /> : <Upload size={16} />}Да, сохранить</button>
        </footer>
      </section>
    </div>
  );
}
