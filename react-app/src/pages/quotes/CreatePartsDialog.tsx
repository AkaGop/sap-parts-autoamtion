/**
 * Excel to fill for the ticked lines of a quote (M4.5, M9.3): SAP system, the lines, then one part per line and the
 * Excel of the new parts is saved right away.
 */
import { useState } from "react";
import { useApp } from "../../app/AppContext";
import { SAP_SYSTEMS } from "../../domain/schema";
import { t } from "../../i18n/t";
import { ValidationError } from "../../repositories/errors";
import { createPartsFromQuote, type CreatedFromQuote, type QuoteLineRec } from "../../services/quote-service";
import { downloadToFill } from "../../services/to-fill-service";
import { Dialog, Field } from "../../ui/Dialog";

export function CreatePartsDialog({
  quoteId,
  lines,
  onClose,
  onDone,
}: {
  quoteId: string;
  lines: QuoteLineRec[];
  onClose: () => void;
  /** `file`: the Excel that was saved */
  onDone: (r: CreatedFromQuote, file?: string) => void;
}) {
  const { ds, can, access } = useApp();
  const [system, setSystem] = useState("P50");
  return (
    <Dialog
      title={t("quotes.excelTitle", { count: lines.length })}
      submitLabel={t("quotes.excelSubmit", { count: lines.length })}
      wide
      onClose={onClose}
      onSubmit={async () => {
        try {
          const r = await createPartsFromQuote(
            ds,
            quoteId,
            lines.map((l) => l.id),
            { sapSystem: system, user: access.email || "local", can },
          );
          const file = r.created.length
            ? await downloadToFill(
                ds,
                r.created.map((c) => c.part),
              )
            : undefined;
          onDone(r, file);
        } catch (e) {
          if (e instanceof ValidationError) return e.issues.map((i) => i.message).join(" ");
          throw e;
        }
      }}
    >
      <p className="hint">{t("quotes.excelHint")}</p>
      <Field label={t("parts.system")} hint={t("parts.systemHint")} htmlFor="qp-system">
        <select id="qp-system" value={system} onChange={(e) => setSystem(e.target.value)}>
          {SAP_SYSTEMS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </Field>
      <ul className="create-lines" data-testid="create-lines">
        {lines.map((l) => (
          <li key={l.id}>
            <strong>{l.pos || t("common.dash")}</strong>
            <span>{l.supplier_part_no || l.mfr_part_no}</span>
            <span className="hint">{l.description}</span>
            {l.ats_matnr ? <span className="chip blocked">{t("quotes.check.IN_SAP")}</span> : null}
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
