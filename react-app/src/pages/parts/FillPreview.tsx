/**
 * The filled Excel on the Parts page (M9.8, decision 92): the whole file as a table before anything is saved. New
 * values are marked, missing ones are yellow, and where app and Excel differ the user picks. Saving gives the text
 * file for the SAP script at once; the same place then says what was saved and what is still missing.
 */
import { Fragment, useState } from "react";
import { useApp } from "../../app/AppContext";
import { useSaveSapFiles } from "../../app/SapFiles";
import { permissionLabel } from "../../domain/access-rules";
import { FIELD_COLUMNS } from "../../domain/to-fill";
import { t } from "../../i18n/t";
import type { SapFiles } from "../../services/sap-export-service";
import {
  fieldLabel,
  type PreviewRow,
  type ToFillApplied,
  type ToFillPreview,
} from "../../services/to-fill-service";
import { hrefFor } from "../../shell/routes";
import { useConfirm } from "../../ui/Confirm";
import { Icon } from "../../ui/Icon";
import { Panel } from "../../ui/kit";
import { errorText } from "../../ui/useLoad";
import { partLabel } from "./part-format";

/** The description is the first column; the others in the order of the Excel. */
const COLUMNS = FIELD_COLUMNS.filter((c) => c.field !== "desc_en");
const NUMBERS = new Set(["price", "moq", "planned_deliv_time"]);
const WIDE = new Set(["class_name", "use_for"]);
const cellClass = (key: string) => (NUMBERS.has(key) ? "num" : WIDE.has(key) ? "fill-wide" : undefined);

const rowName = (r: PreviewRow) =>
  r.part ? partLabel({ ...r.part, ...r.fill }) : t("fill.unknown", { row: r.row });

const CHIP = { submit: "ok", missing: "warning", check: "critical", skipped: "blocked" } as const;

/** The value as it will be saved: the app's, or from the Excel. */
function Value({ r, field, useExcel }: { r: PreviewRow; field: string; useExcel: ReadonlySet<string> }) {
  const picked = r.conflicts.find((c) => c.field === field && useExcel.has(`${r.row}:${field}`));
  const fresh = picked?.excel ?? r.fill[field];
  if (fresh !== undefined)
    return (
      <span className="fill-new" title={t("fill.fromExcel")}>
        {fresh}
      </span>
    );
  if (field === "class_name" && r.filled.classOpen && r.missing.includes(field))
    return <span className="fill-missing">{t("fill.classOpen", { v: r.filled.classOpen })}</span>;
  if (r.missing.includes(field)) return <span className="fill-missing">{t("fill.missing")}</span>;
  const v = (r.part as Record<string, unknown> | null)?.[field];
  return <>{v === null || v === undefined || v === "" ? t("common.dash") : String(v)}</>;
}

export function FillPreview({
  preview,
  more,
  onClose,
  onApply,
  robotOn = false,
}: {
  preview: ToFillPreview;
  /** files waiting after this one */
  more: number;
  onClose: () => void;
  /** returns a message when it could not be saved; `robot`: the text files go to the SAP robot */
  onApply: (useExcel: ReadonlySet<string>, robot: boolean) => Promise<string | void>;
  /** setting workflow.robot */
  robotOn?: boolean;
}) {
  const { can } = useApp();
  const confirm = useConfirm();
  const [useExcel, setUseExcel] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const rows = preview.rows;
  const count = (o: PreviewRow["outcome"]) => rows.filter((r) => r.outcome === o).length;
  const complete = rows.filter((r) => r.outcome === "submit");
  const toSave = rows.length - count("skipped");
  const sapFile = can("sap.create") && complete.length > 0;
  // a difference solved with the Excel value can complete a part too
  const systems = [
    ...new Set(
      rows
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
  const save = async (robot = false) => {
    if (
      robot &&
      systems.includes("P50") &&
      !(await confirm({ message: t("monitor.robotP50"), action: t("monitor.robotStart") }))
    )
      return;
    setBusy(true);
    setError("");
    try {
      const msg = await onApply(useExcel, robot);
      if (msg) setError(msg);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel title={t("fill.title", { file: preview.file })} icon="grid" className="fill-panel">
      <div className="fill-head">
        <p data-testid="fill-summary">
          {t("fill.summary", {
            complete: complete.length,
            total: rows.length,
            open: count("missing") + count("check"),
          })}
          {count("skipped") ? ` ${t("fill.summarySkipped", { count: count("skipped") })}` : ""}
          {more ? ` ${t("fill.more", { count: more })}` : ""}
        </p>
        <div className="fill-actions">
          <button type="button" className="btn" disabled={busy} onClick={onClose}>
            {t("fill.cancel")}
          </button>
          {toSave ? (
            <button
              type="button"
              className="btn btn-primary"
              data-testid="to-fill-save"
              disabled={busy}
              onClick={() => void save()}
            >
              <Icon name={sapFile ? "download" : "check"} size={14} />
              {t(sapFile ? "fill.saveSap" : "fill.save", { count: toSave })}
            </button>
          ) : null}
          {toSave && sapFile && robotOn ? (
            <button
              type="button"
              className="btn btn-primary"
              data-testid="to-fill-robot"
              disabled={busy}
              title={t("monitor.robotStartHint")}
              onClick={() => void save(true)}
            >
              <Icon name="activity" size={14} />
              {t("fill.saveRobot")}
            </button>
          ) : null}
        </div>
      </div>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      {sapFile && systems.includes("P50") ? <p className="form-warn">{t("toFill.sapP50")}</p> : null}
      <div className="table-wrap fill-wrap">
        <table className="grid ref-grid fill-grid" data-testid="to-fill-preview">
          <thead>
            <tr>
              <th scope="col">{t("toFill.colPart")}</th>
              <th scope="col">{t("toFill.colResult")}</th>
              {COLUMNS.map((c) => (
                <th key={c.key} scope="col" className={cellClass(c.key)}>
                  {c.head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const notes = r.outcome === "check" || r.outcome === "skipped" ? r.detail : [];
              return (
                <Fragment key={r.row}>
                  <tr data-outcome={r.outcome}>
                    <th scope="row" className="fill-part">
                      {rowName(r)}
                      {r.part?.sap_system ? <div className="hint">{r.part.sap_system}</div> : null}
                    </th>
                    <td className="nowrap">
                      <span className={`chip ${CHIP[r.outcome]}`}>
                        {t(`fill.outcome.${r.outcome}`, { count: r.missing.length })}
                      </span>
                    </td>
                    {COLUMNS.map((c) => (
                      <td key={c.key} className={cellClass(c.key)}>
                        {r.part ? <Value r={r} field={c.field!} useExcel={useExcel} /> : null}
                      </td>
                    ))}
                  </tr>
                  {notes.length || r.conflicts.length ? (
                    <tr className="fill-notes">
                      <td colSpan={COLUMNS.length + 2}>
                        <div className="fill-note-box">
                          {notes.map((n) => (
                            <p key={n} className="warn-text">
                              {n}
                            </p>
                          ))}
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
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/** After saving: the text file, and what is still open. Also used by the part page (Save and get text file). */
export function SapFilesInfo({ sap }: { sap: SapFiles }) {
  const { ds } = useApp();
  const saveSapFiles = useSaveSapFiles();
  const robot = new Set(sap.robot?.started ?? []);
  const onPc = sap.files.filter((f) => !robot.has(f.fileName));
  const toRobot = sap.files.filter((f) => robot.has(f.fileName));
  return (
    <div data-testid="sap-files">
      {toRobot.length ? (
        <>
          <p>{t("toFill.robotStarted")}</p>
          <ul className="issue-list" data-testid="sap-robot-files">
            {toRobot.map((f) => (
              <li key={f.fileName}>
                <strong>{f.fileName}</strong> {t("toFill.sapParts", { count: f.parts.length })}
              </li>
            ))}
          </ul>
          <p className="hint">{t("toFill.robotNext")}</p>
        </>
      ) : null}
      {sap.robot?.failed.map((f) => (
        <p key={f.file} className="warn-text">
          {t("toFill.robotFailed", f)}
        </p>
      ))}
      {toRobot.length && !onPc.length ? (
        <a className="script-link" href={hrefFor("sap-monitor")}>
          <Icon name="activity" size={14} />
          {t("excel.openMonitor")}
        </a>
      ) : null}
      {onPc.length ? (
        <>
          <p>{t(ds.training ? "training.sapSaved" : "toFill.sapSaved")}</p>
          <ul className="issue-list">
            {onPc.map((f) => (
              <li key={f.fileName}>
                <strong>{f.fileName}</strong> {t("toFill.sapParts", { count: f.parts.length })}{" "}
                <button type="button" className="link-btn" onClick={() => saveSapFiles([f])}>
                  {t(ds.training ? "training.show" : "toFill.sapAgain")}
                </button>
              </li>
            ))}
          </ul>
          <p className="hint">{t(ds.training ? "training.sapNext" : "toFill.sapNext")}</p>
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

export function FillResult({
  result,
  sap,
  onClose,
}: {
  result: ToFillApplied;
  sap: SapFiles;
  onClose: () => void;
}) {
  return (
    <Panel
      title={t("toFill.resultTitle")}
      icon="check"
      className="fill-panel"
      actions={
        <button type="button" className="btn btn-sm" onClick={onClose}>
          {t("common.close")}
        </button>
      }
    >
      <div data-testid="to-fill-result" role="status">
        <SapFilesInfo sap={sap} />
        {!result.submitted.length ? <p>{t("fill.noneComplete")}</p> : null}
        {result.kept.length ? (
          <>
            <p className="warn-text">{t("fill.kept", { count: result.kept.length })}</p>
            <ul className="issue-list">
              {result.kept.map((k) => (
                <li key={k.part.id}>
                  <a href={hrefFor("parts", k.part.id)}>{partLabel(k.part)}</a> {k.reason}
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </Panel>
  );
}
