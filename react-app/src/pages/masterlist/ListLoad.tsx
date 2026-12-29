/** Load the spare part list from Excel (decision 127): choose the file, see what happens, save. */
import { useState } from "react";
import { useApp } from "../../app/AppContext";
import type { Finding } from "../../domain/spare-list";
import { t, type TextKey } from "../../i18n/t";
import { openSpareList, saveSpareList, type SpareListPreview } from "../../services/spare-list-service";
import { Dialog } from "../../ui/Dialog";
import { DropZone } from "../../ui/DropZone";
import { useToast } from "../../ui/Toasts";
import { errorText } from "../../ui/useLoad";

/** Findings on the page; more would not be read. */
const SHOWN = 100;

const said = (f: Finding) =>
  t(`listload.found.${f.kind}` as TextKey, { value: f.value, other: f.other ?? "" });

export function ListLoad({ onClose, onLoaded }: { onClose: () => void; onLoaded: () => void }) {
  const { ds } = useApp();
  const toast = useToast();
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [list, setList] = useState<SpareListPreview | null>(null);
  const [saved, setSaved] = useState<number | null>(null);
  const todo = list ? list.added.length + list.changed.length : 0;

  async function open(file: File | undefined) {
    if (!file) return;
    setReading(true);
    setError("");
    setList(null);
    try {
      setList(await openSpareList(ds, file.name, new Uint8Array(await file.arrayBuffer())));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setReading(false);
    }
  }
  async function save() {
    if (!list) return;
    setSaved(0);
    try {
      const r = await saveSpareList(ds, list, setSaved);
      toast("success", t("listload.done", { added: r.added, changed: r.changed }));
      onLoaded();
    } catch (e) {
      // a part of it may be saved: the figures show it, and the same file can be loaded again
      onLoaded();
      setList(null);
      return t("listload.stopped", { error: errorText(e) });
    } finally {
      setSaved(null);
    }
  }

  return (
    <Dialog
      title={t("listload.title")}
      wide
      // while it saves the window stays: closing it would not stop the saving
      onClose={() => (saved === null ? onClose() : undefined)}
      onSubmit={todo ? save : undefined}
      submitLabel={t("listload.save", { count: todo })}
    >
      <p className="hint">{t("listload.hint")}</p>
      <DropZone
        id="spare-list-file"
        testId="spare-list-drop"
        variant="line"
        title={reading ? t("listload.reading") : t("listload.drop")}
        chooseLabel={t("excel.choose")}
        accept=".xlsx"
        busy={reading || saved !== null}
        onFiles={(files) => open(files[0])}
      />
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      {list ? (
        <div data-testid="spare-list-preview">
          <p>
            <strong>{t("listload.read", { count: list.rows, sheet: list.sheet })}</strong>
          </p>
          <ul>
            <li>{t("listload.added", { count: list.added.length })}</li>
            <li>{t("listload.changed", { count: list.changed.length })}</li>
            <li>{t("listload.same", { count: list.unchanged })}</li>
            {list.own ? <li>{t("listload.own", { count: list.own })}</li> : null}
          </ul>
          {todo ? null : <p>{t("listload.nothing")}</p>}
          {list.findings.length ? (
            <>
              <p>
                <strong>{t("listload.look", { count: list.findings.length })}</strong>
              </p>
              <div className="table-wrap findings">
                <table className="grid ref-grid" data-testid="spare-list-findings">
                  <thead>
                    <tr>
                      <th scope="col">{t("listload.row")}</th>
                      <th scope="col">{t("listload.what")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.findings.slice(0, SHOWN).map((f, i) => (
                      <tr key={i}>
                        <td className="num">{f.row}</td>
                        <td>{said(f)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {list.findings.length > SHOWN ? (
                <p className="hint">{t("listload.moreFound", { count: list.findings.length - SHOWN })}</p>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
      {saved !== null ? <p role="status">{t("listload.saving", { done: saved, count: todo })}</p> : null}
    </Dialog>
  );
}
