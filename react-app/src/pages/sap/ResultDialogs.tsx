/** SAP results (M5.3): type the SAP number, mark "not created", and the import preview of a filled file. */
import { useState } from "react";
import { useApp } from "../../app/AppContext";
import type { ResultOutcome } from "../../domain/sap-results";
import type { RecordOf } from "../../domain/types";
import { t, type TextKey } from "../../i18n/t";
import { ValidationError } from "../../repositories/errors";
import {
  applyResults,
  enterSapNumber,
  markNotCreated,
  type ApplyResult,
  type ResultPreview,
} from "../../services/sap-results-service";
import { Dialog, Field } from "../../ui/Dialog";
import { partLabel, statusLabel } from "../parts/part-format";

type Part = RecordOf<"parts">;

const issueText = (e: unknown) => {
  if (e instanceof ValidationError) return e.issues.map((i) => i.message).join(" ");
  throw e;
};

export const OUTCOME_CHIP: Record<ResultOutcome, string> = {
  created: "ok",
  failed: "critical",
  duplicate: "critical",
  open: "neutral",
  changed: "warning",
  extra: "neutral",
};

export function EnterNumberDialog({
  part,
  onClose,
  onDone,
}: {
  part: Part;
  onClose: () => void;
  onDone: (p: Part) => void;
}) {
  const { ds, can, access } = useApp();
  const [matnr, setMatnr] = useState("");
  return (
    <Dialog
      title={t("sap.enterTitle", { name: partLabel(part) })}
      submitLabel={t("sap.enterSubmit")}
      onClose={onClose}
      onSubmit={async () => {
        try {
          onDone(
            await enterSapNumber(ds, part.id, matnr, { user: access.email || "local", can, now: new Date() }),
          );
        } catch (e) {
          return issueText(e);
        }
      }}
    >
      <p className="hint">
        {part.desc_en}
        {part.mfr_part_no ? <span className="supplier-no">{part.mfr_part_no}</span> : null}
      </p>
      <Field label={t("sap.matnr")} hint={t("sap.matnrHint")} htmlFor="sap-matnr">
        <input
          id="sap-matnr"
          autoFocus
          inputMode="numeric"
          maxLength={18}
          value={matnr}
          onChange={(e) => setMatnr(e.target.value)}
        />
      </Field>
    </Dialog>
  );
}

export function NotCreatedDialog({
  part,
  onClose,
  onDone,
}: {
  part: Part;
  onClose: () => void;
  onDone: (p: Part) => void;
}) {
  const { ds, can } = useApp();
  const [reason, setReason] = useState("");
  return (
    <Dialog
      title={t("sap.notCreatedTitle", { name: partLabel(part) })}
      submitLabel={t("sap.notCreatedSubmit")}
      danger
      onClose={onClose}
      onSubmit={async () => {
        try {
          onDone(await markNotCreated(ds, part.id, reason, { can }));
        } catch (e) {
          return issueText(e);
        }
      }}
    >
      <p className="hint">{t("sap.notCreatedHint")}</p>
      <Field label={t("sap.notCreatedReason")} htmlFor="sap-reason">
        <textarea
          id="sap-reason"
          autoFocus
          rows={3}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Field>
    </Dialog>
  );
}

export function ImportResultsDialog({
  fileName,
  bytes,
  preview,
  onClose,
  onDone,
}: {
  fileName: string;
  bytes: Uint8Array;
  preview: ResultPreview;
  onClose: () => void;
  onDone: (r: ApplyResult) => void;
}) {
  const { ds, can, access } = useApp();
  const taking = preview.rows.filter(
    (r) => ["created", "failed", "duplicate"].includes(r.outcome) && r.current === "in_handover",
  ).length;
  return (
    <Dialog
      title={t("sap.importTitle", { file: fileName })}
      submitLabel={t("sap.importSubmit", { count: taking })}
      wide
      onClose={onClose}
      onSubmit={
        preview.problem || !taking
          ? undefined
          : async () => {
              try {
                onDone(
                  await applyResults(ds, bytes, {
                    user: access.email || "local",
                    can,
                    now: new Date(),
                    fileName,
                  }),
                );
              } catch (e) {
                return issueText(e);
              }
            }
      }
    >
      {preview.problem ? (
        <div className="form-error" role="alert" data-testid="import-problem">
          {preview.problem}
        </div>
      ) : (
        <>
          <p className="hint">{t("sap.importHint")}</p>
          <div className="table-wrap">
            <table className="grid ref-grid" data-testid="import-preview">
              <thead>
                <tr>
                  <th scope="col">{t("sap.col.row")}</th>
                  <th scope="col">{t("dash.col.part")}</th>
                  <th scope="col">{t("sap.col.outcome")}</th>
                  <th scope="col">{t("sap.matnr")}</th>
                  <th scope="col">{t("sap.col.message")}</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((r) => (
                  <tr key={r.row} data-outcome={r.outcome}>
                    <td className="num">{r.row}</td>
                    <td>
                      {r.name || t("common.dash")}
                      {r.mfr_part_no ? <div className="hint">{r.mfr_part_no}</div> : null}
                    </td>
                    <td>
                      <span className={`chip ${OUTCOME_CHIP[r.outcome]}`}>
                        {t(`sap.outcome.${r.outcome}` as TextKey)}
                      </span>
                      {r.part_id && r.current !== "in_handover" && r.current ? (
                        <div className="hint">{t("sap.alreadyDone", { status: statusLabel(r.current) })}</div>
                      ) : null}
                    </td>
                    <td className="nowrap">{r.matnr}</td>
                    <td>
                      {r.message}
                      {r.note ? <div className="hint">{r.note}</div> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Dialog>
  );
}
