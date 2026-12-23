import { Component, type ReactNode } from "react";
import { t } from "../i18n/t";
import { errorText } from "./errors";

/** Keeps one broken page from taking down the whole app. `resetKey` change = try again. */
export class ErrorBoundary extends Component<
  { children: ReactNode; resetKey: string },
  { error: Error | null }
> {
  override state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }

  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="panel" role="alert">
        <div className="panel-body">
          <h2>{t("error.title")}</h2>
          <p>{t("error.text", { message: errorText(error) })}</p>
          <button type="button" className="btn" onClick={() => this.setState({ error: null })}>
            {t("error.retry")}
          </button>
        </div>
      </div>
    );
  }
}
