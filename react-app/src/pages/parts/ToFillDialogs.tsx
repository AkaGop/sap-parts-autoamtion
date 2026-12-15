/**
 * To-fill Excel (M9.1, decision 84): the preview of a dropped file (what each row changes, conflicts to choose)
 * and the result after saving. Since M9.7 (decision 90) the SAP file of the complete parts is saved right away.
 */
import { useState } from "react";
import { useApp } from "../../app/AppContext";
import { permissionLabel } from "../../domain/access-rules";
import { t } from "../../i18n/t";
import {
  fieldLabel,
  type PreviewRow,
  type ToFillApplied,
  type ToFillPreview,
} from "../../services/to-fill-service";
import type { SapFiles } from "../../services/sap-export-service";
import { hrefFor } from "../../shell/routes";
import { Dialog } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { partLabel } from "./part-format";
import { saveSapFile } from "./PartsSapBar";

const rowName = (r: PreviewRow) => (r.part ? partLabel(r.part) : r.id);

function outcomeText(r: PreviewRow): string {
  const list = r.detail.slice(0, 4).join(", ") + (r.detail.length > 4 ? ", ..." : "");
  return t(`toFill.outcome.${r.outcome}`, { list });
}

export function ToFillPreviewDialog({
  preview,
  onClose,
  onApply,
}: {
  preview: ToFillPreview;
  onClose: () => void;
  onApply: (useExcel: ReadonlySet<string>) => Promise<string | void>;
}) {
  const { can } = useApp();
  const [useExcel, setUseExcel] = useState<ReadonlySet<string>>(new Set());
  const toSave = preview.rows.filter((r) => r.outcome !== "skipped").length;
  const complete = preview.rows.filter((r) => r.outcome === "submit");
  const sapFile = can("sap.create") && complete.length > 0;
  // a conflict solved with the Excel value can complete a part too
  const systems = [
    ...new Set(
      preview.rows
        .filter((r) => r.outcome === "submit" || (r.outcome !== "skipped" && r.conflicts.length))
        .map((r) => r.part?.sap_system ?? ""),
    ),
  ].sort();
  const pick = (key: string, on: boolean) =>
    setUseExcel((s) => {
      const n = new Set(s);
      if (on) n.add(key);
      else n.delete(key);
      return n;
    });
  return (
    <Dialog
      title={t("toFill.previewTitle", { file: preview.file })}
      submitLabel={t(sapFile ? "toFill.applySap" : "toFill.apply", { count: toSave })}
      wide
      onClose={onClose}
      onSubmit={toSave ? () => onApply(useExcel) : undefined}
    >
      <p className="hint">{t("toFill.previewHint")}</p>
      <div className="table-wrap">
        <table className="grid" data-testid="to-fill-preview">
          <thead>
            <tr>
              <th scope="col">{t("toFill.colPart")}</th>
              <th scope="col">{t("toFill.colResult")}</th>
              <th scope="col">{t("toFill.colChanges")}</th>
            </tr>
          </thead>
          <tbody>
            {preview.rows.map((r) => {
              const filled = Object.keys(r.fill).map(fieldLabel);
              return (
                <tr key={r.row} data-outcome={r.outcome}>
                  <td>{rowName(r)}</td>
                  <td className={r.outcome === "submit" ? "ok-text" : "warn-text"}>{outcomeText(r)}</td>
                  <td>
                    {r.outcome === "skipped" ? null : (
                      <>
                        <div>
                          {filled.length
                            ? t("toFill.filled", { list: filled.join(", ") })
                            : t("toFill.noChange")}
                          {r.confirmDe ? ` · ${t("toFill.germanOk")}` : ""}
                          {r.remark ? ` · ${t("toFill.remark")}` : ""}
                        </div>
                        {r.conflicts.map((c) => {
                          const key = `${r.row}:${c.field}`;
                          return (
                            <label key={key} className="check-line" data-testid="to-fill-conflict">
                              <input
                                type="checkbox"
                                checked={useExcel.has(key)}
                                onChange={(e) => pick(key, e.target.checked)}
                              />{" "}
                              {t("toFill.conflict", {
                                field: fieldLabel(c.field),
                                app: c.app,
                                excel: c.excel,
                              })}{" "}
                              <span className="hint">{t("toFill.useExcel")}</span>
                            </label>
                          );
                        })}
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {sapFile ? (
        <div data-testid="to-fill-sap-note">
          <p className="hint">{t("toFill.sapNote", { systems: systems.join(", ") })}</p>
          {systems.includes("P50") ? <p className="form-warn">{t("toFill.sapP50")}</p> : null}
        </div>
      ) : null}
    </Dialog>
  );
}

/** The SAP files just saved, or why there is none. */
function SapFilesInfo({ sap }: { sap: SapFiles }) {
  return (
    <div data-testid="sap-files">
      {sap.files.length ? (
        <>
          <p>{t("toFill.sapSaved")}</p>
          <ul className="issue-list">
            {sap.files.map((f) => (
              <li key={f.fileName}>
                <strong>{f.fileName}</strong> {t("toFill.sapParts", { count: f.parts.length })}{" "}
                <button type="button" className="link-btn" onClick={() => saveSapFile(f)}>
                  {t("toFill.sapAgain")}
                </button>
              </li>
            ))}
          </ul>
          <p className="hint">{t("toFill.sapNext")}</p>
          <a className="script-link" href={hrefFor("sap-monitor")}>
            <Icon name="activity" size={14} />
            {t("excel.openMonitor")}
          </a>
        </>
      ) : null}
      {sap.failed.map((f) => (
        <p key={f.system} className="warn-text">
          {t("toFill.sapFailed", { system: f.system, reason: f.reason })}
        </p>
      ))}
      {sap.noRight ? (
        <p className="warn-text">
          {t("toFill.sapNoRight")} {t("excel.noRight", { right: permissionLabel("sap.create") })}
        </p>
      ) : null}
    </div>
  );
}

export function ToFillResultDialog({
  result,
  sap,
  onClose,
}: {
  result: ToFillApplied;
  sap: SapFiles;
  onClose: () => void;
}) {
  return (
    <Dialog title={t("toFill.resultTitle")} onClose={onClose}>
      <div data-testid="to-fill-result">
        <p>
          {t("toFill.done", {
            submitted: result.submitted.length,
            saved: result.saved.length,
            skipped: result.skipped.length,
          })}
        </p>
        {result.submitted.length ? (
          <>
            <p>{t("bulk.submitted", { count: result.submitted.length })}</p>
            <ul className="issue-list">
              {result.submitted.map((p) => (
                <li key={p.id}>{partLabel(p)}</li>
              ))}
            </ul>
          </>
        ) : null}
        <SapFilesInfo sap={sap} />
        {result.kept.length ? (
          <>
            <p className="warn-text">{t("bulk.kept", { count: result.kept.length })}</p>
            <ul className="issue-list">
              {result.kept.map((k) => (
                <li key={k.part.id}>{t("bulk.keptLine", { name: partLabel(k.part), reason: k.reason })}</li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </Dialog>
  );
}
