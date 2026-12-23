/**
 * Excel workflow (M9.2, decision 85): pick all or some lines of a quote, after its file is dropped on the Parts page
 * or from the page of the quote; they become parts in To fill and their To-fill Excel is downloaded at once.
 */
import { useState } from "react";
import { useApp } from "../../app/AppContext";
import { SAP_SYSTEMS } from "../../domain/schema";
import type { RecordOf } from "../../domain/types";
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
import { statusLabel } from "./part-format";

export interface LinesDone {
  created: CreatedFromQuote;
  /** parts from before that are not filled yet: they are in the Excel again */
  again: RecordOf<"parts">[];
  file: string;
}

export function QuoteLinesDialog({
  quote,
  lines,
  parts,
  start,
  onClose,
  onDone,
}: {
  quote: Quote;
  lines: readonly QuoteLineRec[];
  /** the part each line already has (partsOfLines) */
  parts: ReadonlyMap<string, RecordOf<"parts">>;
  /** the lines ticked at first; without it all that can be ticked */
  start?: ReadonlySet<string>;
  onClose: () => void;
  onDone: (r: LinesDone) => void;
}) {
  const { ds, can, access } = useApp();
  const [system, setSystem] = useState("P50");
  // a line cannot be ticked when it is in SAP, or when its part is filled already
  const blocked = (l: QuoteLineRec) => {
    const part = parts.get(l.id);
    return part ? part.status !== "to_fill" : !!l.ats_matnr;
  };
  const open = lines.filter((l) => !blocked(l));
  const [ticked, setTicked] = useState<ReadonlySet<string>>(
    () => new Set(open.filter((l) => start?.has(l.id) ?? true).map((l) => l.id)),
  );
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
          const fresh = [...ticked].filter((id) => !parts.has(id));
          const created = fresh.length
            ? await createPartsFromQuote(ds, quote.id, fresh, {
                sapSystem: system,
                user: access.email || "local",
                can,
              })
            : { created: [], skipped: [] };
          // two lines can have the same part
          const again = [
            ...new Map([...ticked].flatMap((id) => parts.get(id) ?? []).map((p) => [p.id, p])).values(),
          ];
          const all = [...created.created.map((c) => c.part), ...again];
          const file = all.length ? await downloadToFill(ds, all) : "";
          onDone({ created, again, file });
        } catch (e) {
          if (e instanceof ValidationError) return e.issues.map((i) => i.message).join(" ");
          throw e;
        }
      }}
    >
      <p className={open.length ? "hint" : "form-warn"}>
        {t(open.length ? "toFill.linesHint" : "toFill.linesAllDone")}
      </p>
      {/* parts from before keep their SAP system */}
      {open.some((l) => !parts.has(l.id)) ? (
        <Field label={t("parts.system")} hint={t("parts.systemHint")} htmlFor="ql-system">
          <select id="ql-system" value={system} onChange={(e) => setSystem(e.target.value)}>
            {SAP_SYSTEMS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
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
                    {parts.has(l.id) ? (
                      <span className={`chip ${blocked(l) ? "blocked" : "neutral"}`}>
                        {blocked(l) ? statusLabel(parts.get(l.id)!.status) : t("toFill.linesAgain")}
                      </span>
                    ) : l.ats_matnr ? (
                      <span className="chip blocked">{t("quotes.check.IN_SAP")}</span>
                    ) : (
                      <span className={`chip ${CHECK_CHIP[l.check] ?? "neutral"}`}>
                        {t(`quotes.check.${l.check}`)}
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
