/**
 * Loading a page's data (M6.2): data / error / retry in one place, so no page stays on "Loading..." when the data
 * source fails (offline, SharePoint throttling, no rights). The caller renders <LoadFailed> for the error.
 */
import { useCallback, useEffect, useState, type DependencyList } from "react";
import { t } from "../i18n/t";
import { errorText } from "./errors";
import { Icon } from "./Icon";

export { errorText };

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

/**
 * The same for a page that keeps its rows itself (a table people edit): `reload` runs on opening, and what fails is
 * said. `again` also is the "Discard" of a save bar.
 */
export function useFirstLoad(reload: () => Promise<unknown>) {
  const [loadError, setLoadError] = useState<string | null>(null);
  const again = useCallback(() => {
    setLoadError(null);
    reload().catch((e: unknown) => setLoadError(errorText(e)));
  }, [reload]);
  useEffect(again, [again]);
  return { loadError, again };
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
