/** Settings > Data: files of quotes and attachments in the SharePoint library (M15.3). Only there when it is connected. */
import { useState } from "react";
import { useApp } from "../../app/AppContext";
import { t } from "../../i18n/t";
import { moveToLibrary, startLibrary, stopLibrary } from "../../services/library-service";
import type { TrialResult } from "../../services/library-trial";
import { Panel } from "../../ui/kit";
import { useToast } from "../../ui/Toasts";
import { errorText, LoadFailed, useLoad } from "../../ui/useLoad";

export function LibraryPanel() {
  const { ds, can } = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState("");
  const [round, setRound] = useState(0);
  const [failed, setFailed] = useState<TrialResult[]>([]);
  const [left, setLeft] = useState<string[]>([]);
  const library = can("settings.edit") ? ds.library : undefined;
  const load = useLoad(
    async () => (library ? { on: await library.isOn(), ...(await library.places()) } : null),
    [library, round],
  );
  if (!library) return null;

  const work = async (text: string, step: () => Promise<void>) => {
    setBusy(text);
    setFailed([]);
    setLeft([]);
    try {
      await step();
    } catch (e) {
      toast("error", errorText(e));
    } finally {
      setBusy("");
      setRound((n) => n + 1);
    }
  };
  const start = () =>
    work(t("library.trying"), async () => {
      const bad = (await startLibrary(ds, new Date())).filter((r) => !r.ok);
      setFailed(bad);
      if (!bad.length) toast("success", t("library.started"));
    });
  const move = () =>
    work(t("library.moving", { done: 0, count: load.data?.list ?? 0 }), async () => {
      const r = await moveToLibrary(ds, (done, count) => setBusy(t("library.moving", { done, count })));
      setLeft(r.left);
      toast("success", t("library.moved", { count: r.moved }));
    });
  const stop = () => work(t("common.saving"), () => stopLibrary(ds));

  const s = load.data;
  return (
    <Panel title={t("library.title")} icon="folder">
      <p className="hint group-sub">{t("library.sub")}</p>
      {load.error ? <LoadFailed error={load.error} retry={load.retry} /> : null}
      {s ? (
        <>
          <p data-testid="library-state">
            {t(s.on ? "library.on" : "library.off")} {t("library.places", { count: s.library, list: s.list })}
          </p>
          <div className="panel-buttons">
            {!s.on ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={!!busy}
                onClick={() => void start()}
              >
                {t("library.start")}
              </button>
            ) : null}
            {s.on && s.list ? (
              <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => void move()}>
                {t("library.move", { count: s.list })}
              </button>
            ) : null}
            {s.on ? (
              <button type="button" className="btn" disabled={!!busy} onClick={() => void stop()}>
                {t("library.stop")}
              </button>
            ) : null}
          </div>
        </>
      ) : load.error ? null : (
        <p className="hint">{t("common.loading")}</p>
      )}
      {busy ? (
        <p className="hint" role="status">
          {busy}
        </p>
      ) : null}
      {failed.length ? (
        <div className="form-error" role="alert" data-testid="library-failed">
          {t("library.failed")}
          <ul>
            {failed.map((r) => (
              <li key={r.step}>
                {t("library.failedStep", { step: t(`library.step.${r.step}`), detail: r.detail })}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {left.length ? (
        <div className="notice" role="alert" data-testid="library-left">
          {t("library.left")}
          <ul>
            {left.map((name, i) => (
              <li key={i}>{name}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </Panel>
  );
}
