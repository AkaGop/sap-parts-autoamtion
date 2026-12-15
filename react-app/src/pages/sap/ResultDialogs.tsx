/** SAP results by hand (M5.3): type the SAP number, or mark a part "not created". */
import { useState } from "react";
import { useApp } from "../../app/AppContext";
import type { RecordOf } from "../../domain/types";
import { t } from "../../i18n/t";
import { ValidationError } from "../../repositories/errors";
import { enterSapNumber, markNotCreated } from "../../services/sap-results-service";
import { Dialog, Field } from "../../ui/Dialog";
import { partLabel } from "../parts/part-format";

type Part = RecordOf<"parts">;

const issueText = (e: unknown) => {
  if (e instanceof ValidationError) return e.issues.map((i) => i.message).join(" ");
  throw e;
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
