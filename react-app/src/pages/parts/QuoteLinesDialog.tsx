/**
 * Excel workflow (M9.2, decision 85): after a supplier PDF / spare part list is dropped on the Parts page, pick all
 * or some of its lines; they become parts in To fill and their To-fill Excel is downloaded at once.
 */
import { useState } from "react";
import { useApp } from "../../app/AppContext";
import { SAP_SYSTEMS } from "../../domain/schema";
import { t } from "../../i18n/t";
import { ValidationError } from "../../repositories/errors";
import {
  createPartsFromQuote,
  type CreatedFromQuote,
  type Quote,
  type QuoteLineRec,
} from "../../services/quote-service";
import { downloadToFill } from "../../services/to-fill-service";
import { Dialog, Field } from "../../ui/Dialog";
import { CHECK_CHIP, money } from "../quotes/quote-format";

export interface LinesDone {
  created: CreatedFromQuote;
  file: string;
}

/** A line that cannot become a part: already in SAP, or a part was made from it before. */
const blocked = (l: QuoteLineRec) => !!l.ats_matnr || !!l.part_id;

export function QuoteLinesDialog({
  quote,
  lines,
  onClose,
  onDone,
}: {
  quote: Quote;
  lines: QuoteLineRec[];
  onClose: () => void;
  onDone: (r: LinesDone) => void;
}) {
  const { ds, can, access } = useApp();
  const [system, setSystem] = useState("P50");
  const open = lines.filter((l) => !blocked(l));
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() => new Set(open.map((l) => l.id)));
  const allOn = open.length > 0 && open.every((l) => ticked.has(l.id));
  const tick = (id: string, on: boolean) =>
    setTicked((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });
  const title = [quote.supplier_name, quote.quote_no].filter(Boolean).join(" · ") || quote.file_name;
  return (
    <Dialog
      title={t("toFill.linesTitle", { name: title })}
      submitLabel={t("toFill.linesSubmit", { count: ticked.size })}
      wide
      onClose={onClose}
      onSubmit={async () => {
        if (!ticked.size) return t("toFill.linesNone");
        try {
          const created = await createPartsFromQuote(ds, quote.id, [...ticked], {
            sapSystem: system,
            user: access.email || "local",
            can,
          });
          const file = created.created.length
            ? await downloadToFill(
                ds,
                created.created.map((c) => c.part),
              )
            : "";
          onDone({ created, file });
        } catch (e) {
          if (e instanceof ValidationError) return e.issues.map((i) => i.message).join(" ");
          throw e;
        }
      }}
    >
      <p className="hint">{t("toFill.linesHint")}</p>
      <Field label={t("parts.system")} hint={t("parts.systemHint")} htmlFor="ql-system">
        <select id="ql-system" value={system} onChange={(e) => setSystem(e.target.value)}>
          {SAP_SYSTEMS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </Field>
      <div className="table-wrap">
        <table className="grid" data-testid="quote-lines-pick">
          <thead>
            <tr>
              <th scope="col" className="sel-col">
                <input
                  type="checkbox"
                  aria-label={t("toFill.linesAll")}
                  checked={allOn}
                  disabled={!open.length}
                  onChange={(e) => setTicked(new Set(e.target.checked ? open.map((l) => l.id) : []))}
                />
              </th>
              <th scope="col">{t("toFill.linesPos")}</th>
              <th scope="col">{t("toFill.linesPartNo")}</th>
              <th scope="col">{t("toFill.linesDesc")}</th>
              <th scope="col" className="num">
                {t("toFill.linesPrice")}
              </th>
              <th scope="col">{t("toFill.linesCheck")}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => {
              const no = l.supplier_part_no || l.mfr_part_no || t("common.dash");
              return (
                <tr key={l.id}>
                  <td className="sel-col">
                    <input
                      type="checkbox"
                      aria-label={t("toFill.linesTick", { pos: l.pos || no })}
                      checked={ticked.has(l.id)}
                      disabled={blocked(l)}
                      onChange={(e) => tick(l.id, e.target.checked)}
                    />
                  </td>
                  <td>{l.pos || t("common.dash")}</td>
                  <td>{no}</td>
                  <td>{l.description}</td>
                  <td className="num">{money(l.unit_price, l.currency)}</td>
                  <td>
                    {l.ats_matnr ? (
                      <span className="chip blocked">{t("quotes.check.IN_SAP")}</span>
                    ) : l.part_id ? (
                      <span className="chip neutral">{t("toFill.linesHasPart")}</span>
                    ) : (
                      <span className={`chip ${CHECK_CHIP[l.check] ?? "neutral"}`}>
                        {t(`quotes.check.${l.check}` as never)}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Dialog>
  );
}
