/**
 * Loading a page's data (M6.2): data / error / retry in one place, so no page stays on "Loading..." when the data
 * source fails (offline, SharePoint throttling, no rights). The caller renders <LoadFailed> for the error.
 */
import { useCallback, useEffect, useState, type DependencyList } from "react";
import { t } from "../i18n/t";
import { ValidationError } from "../repositories/errors";
import { Icon } from "./Icon";

/** Message of a thrown value. */
export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The same for saving: refused values are named without the technical list name in front. */
export const problemText = (e: unknown) =>
  e instanceof ValidationError ? e.issues.map((i) => i.message).join(" ") : errorText(e);

export interface Loaded<T> {
  data: T | undefined;
  error: string | null;
  /** load again (after an error, or after a change) */
  retry: () => void;
}

export function useLoad<T>(load: () => Promise<T>, deps: DependencyList): Loaded<T> {
  const [state, setState] = useState<{ data: T | undefined; error: string | null }>({
    data: undefined,
    error: null,
  });
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    load().then(
      (data) => live && setState({ data, error: null }),
      (e: unknown) => live && setState({ data: undefined, error: errorText(e) }),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, round]);
  const retry = useCallback(() => {
    setState((s) => ({ data: s.data, error: null }));
    setRound((r) => r + 1);
  }, []);
  return { ...state, retry };
}

/** Error box with the reason and a Try again button. */
export function LoadFailed({ error, retry }: { error: string; retry: () => void }) {
  return (
    <div className="load-failed" role="alert">
      <Icon name="alert" size={18} />
      <div>
        <strong>{t("load.failed")}</strong>
        <p className="hint">{error}</p>
      </div>
      <button type="button" className="btn btn-sm" onClick={retry}>
        {t("load.retry")}
      </button>
    </div>
  );
}
