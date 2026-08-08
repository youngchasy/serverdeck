import { Component, type ErrorInfo, type ReactNode } from "react";
import { CircleAlert, RotateCcw } from "lucide-react";

interface ViewErrorBoundaryProps {
  children: ReactNode;
  resetKey: string;
  onRecover: () => void;
}

interface ViewErrorBoundaryState {
  error: Error | null;
}

export class ViewErrorBoundary extends Component<ViewErrorBoundaryProps, ViewErrorBoundaryState> {
  state: ViewErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ViewErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("ServerDeck view failed", error, info.componentStack);
  }

  componentDidUpdate(previous: ViewErrorBoundaryProps) {
    if (previous.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="page view-error-state">
        <CircleAlert size={34} />
        <span className="eyebrow">РАЗДЕЛ НЕ ЗАГРУЗИЛСЯ</span>
        <h2>Интерфейс остался доступен</h2>
        <p>{this.state.error.message || "Произошла непредвиденная ошибка представления."}</p>
        <div>
          <button className="button secondary" onClick={() => this.setState({ error: null })}>
            <RotateCcw size={16} />Повторить
          </button>
          <button className="button primary" onClick={this.props.onRecover}>Вернуться к обзору</button>
        </div>
      </div>
    );
  }
}
