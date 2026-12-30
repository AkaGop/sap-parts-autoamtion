/** Import from Excel (M2.3): choose the file -> preview new / changed / deleted -> import. */
import { errorText } from "../../ui/errors";
import { useState } from "react";
import { useApp } from "../../app/AppContext";
import type { RefEntity } from "../../domain/reference-config";
import { SCHEMA, type FieldDef } from "../../domain/schema";
import { t } from "../../i18n/t";
import {
  applyImport,
  IMPORTERS,
  keyField,
  previewImport,
  type ImportPreview,
} from "../../services/import-service";
import { Dialog } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { cellText } from "./ref-format";

const SHOW = 30;
const MAX_PROBLEMS = 20;
const fmt = (v: unknown) => cellText(undefined, v) || t("common.empty");

export function ImportDialog({
  entity,
  onClose,
  onDone,
}: {
  entity: RefEntity;
  onClose: () => void;
  onDone: (summary: string) => Promise<void>;
}) {
  const { ds } = useApp();
  const imp = IMPORTERS[entity];
  const def = SCHEMA[entity];
  const kf = keyField(entity);
  const [p, setP] = useState<ImportPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [deleteMissing, setDeleteMissing] = useState(true);

  async function choose(f: File) {
    setReading(true);
    setError(null);
    setP(null);
    try {
      setP(await previewImport(ds, entity, { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setReading(false);
    }
  }

  const missing = p ? p.removed.length + p.deactivate.length : 0;
  const total = p ? p.added.length + p.changed.length + (deleteMissing ? missing : 0) : 0;
  const canImport = p && !p.problems.length && total > 0;

  return (
    <Dialog
      wide
      title={t("imp.title", { list: def.label })}
      submitLabel={t("imp.apply", { count: total })}
      onClose={onClose}
      onSubmit={
        canImport
          ? async () => {
              const r = await applyImport(ds, p, { deleteMissing });
              await onDone(
                t(r.deactivated ? "imp.doneDeactivated" : "imp.done", {
                  added: r.added,
                  changed: r.changed,
                  removed: r.removed,
                  deactivated: r.deactivated,
                }),
              );
            }
          : undefined
      }
    >
      <p className="hint">{t("imp.sub", { file: imp.file })}</p>
      <label className="btn file-btn">
        <Icon name="folder" size={15} />
        {p ? t("imp.chooseOther") : t("imp.choose")}
        <input
          type="file"
          accept={imp.accept}
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void choose(f);
          }}
        />
      </label>
      {reading ? <p className="hint">{t("imp.reading")}</p> : null}
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      {p ? (
        <div className="import-preview" data-testid="import-preview">
          <p>
            <strong>{p.fileName}</strong>
          </p>
          <div className="chip-row import-counts">
            <span className="chip ok">{t("imp.added", { count: p.added.length })}</span>
            <span className="chip info">{t("imp.changed", { count: p.changed.length })}</span>
            <span className="chip warning">{t("imp.removed", { count: missing })}</span>
            <span className="chip neutral">{t("imp.unchanged", { count: p.unchanged })}</span>
          </div>
          {p.skipped.length ? (
            <p className="hint">{t("imp.skipped", { list: p.skipped.join(", ") })}</p>
          ) : null}
          {p.problems.length ? (
            <div className="form-error" role="alert">
              <strong>{t("imp.problems", { count: p.problems.length })}</strong>
              <ul className="issue-list">
                {p.problems.slice(0, MAX_PROBLEMS).map((x) => (
                  <li key={`${x.row}|${x.field}|${x.message}`}>
                    {t("imp.problemRow", { row: x.row, message: x.message })}
                  </li>
                ))}
              </ul>
            </div>
          ) : total === 0 ? (
            <p className="notice">{t("imp.nothing")}</p>
          ) : null}
          {p.changed.length ? (
            <section aria-label={t("imp.changedTitle")}>
              <h3 className="import-h">{t("imp.changedTitle")}</h3>
              <ul className="import-list">
                {p.changed.slice(0, SHOW).map((c, i) => (
                  <li key={`${i}-${c.key}`}>
                    <strong>{c.key}</strong>
                    {Object.entries(c.fields).map(([f, [a, b]]) => (
                      <span key={f} className="import-change">
                        {t("imp.fieldChange", {
                          field: (def.fields as Record<string, FieldDef>)[f]?.label ?? f,
                          from: fmt(a),
                          to: fmt(b),
                        })}
                      </span>
                    ))}
                  </li>
                ))}
              </ul>
              {p.changed.length > SHOW ? (
                <p className="hint">{t("imp.more", { count: p.changed.length - SHOW })}</p>
              ) : null}
            </section>
          ) : null}
          {p.added.length ? (
            <section aria-label={t("imp.addedTitle")}>
              <h3 className="import-h">{t("imp.addedTitle")}</h3>
              <p className="import-keys">
                {p.added
                  .slice(0, SHOW)
                  .map((a) => String(a[kf]))
                  .join(", ")}
              </p>
              {p.added.length > SHOW ? (
                <p className="hint">{t("imp.more", { count: p.added.length - SHOW })}</p>
              ) : null}
            </section>
          ) : null}
          {missing ? (
            <section aria-label={t("imp.removedTitle")}>
              <h3 className="import-h">{t("imp.removedTitle")}</h3>
              {p.removed.length ? (
                <p className="import-keys">
                  {p.removed
                    .slice(0, SHOW)
                    .map((a) => String(a[kf]))
                    .join(", ")}
                </p>
              ) : null}
              {p.removed.length > SHOW ? (
                <p className="hint">{t("imp.more", { count: p.removed.length - SHOW })}</p>
              ) : null}
              {p.deactivate.length ? (
                <p className="import-keys" data-testid="import-deactivate">
                  {t("imp.deactivate", {
                    count: p.deactivate.length,
                    list: p.deactivate
                      .slice(0, SHOW)
                      .map((a) => String(a[kf]))
                      .join(", "),
                  })}
                </p>
              ) : null}
              <label className="check">
                <input
                  type="checkbox"
                  checked={deleteMissing}
                  onChange={(e) => setDeleteMissing(e.target.checked)}
                />
                {t(p.deactivate.length ? "imp.deleteMissingUsed" : "imp.deleteMissing", { count: missing })}
              </label>
            </section>
          ) : null}
        </div>
      ) : null}
    </Dialog>
  );
}
