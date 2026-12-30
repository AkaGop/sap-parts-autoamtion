/** The parts read from a quote, with their checks. A click on a line shows it in the file. */
import type { RecordOf } from "../../domain/types";
import { t, type TextKey } from "../../i18n/t";
import { issuesOf, type QuoteLineRec } from "../../services/quote-service";
import { hrefFor } from "../../shell/routes";
import { partLabel, STATUS_CHIP, statusLabel } from "../parts/part-format";
import { CHECK_CHIP, money, qtyText } from "./quote-format";
import { Issues } from "./QuoteInfo";

/** A value the reader did not find: a dash, with the reason on hover and for screen readers. */
function Missing() {
  return (
    <span className="missing" title={t("quotes.missing")}>
      {t("common.dash")}
      <span className="sr-only">{t("quotes.missing")}</span>
    </span>
  );
}

/** Qty (M7.5): the quantity; price lists without one (Hirata) give their MOQ as the quantity; neither -> a dash. */
function QtyCell({ qty, moq, unit }: { qty: number | null; moq: number | null; unit: string | null }) {
  const n = qty ?? moq;
  if (n !== null) return <>{`${qtyText(n)} ${unit ?? ""}`.trim()}</>;
  return (
    <>
      <Missing /> {unit ?? ""}
    </>
  );
}

function PriceCell({ line: l }: { line: QuoteLineRec }) {
  return (
    <>
      {l.unit_price === null ? <Missing /> : money(l.unit_price, l.currency)}
      {l.price_per && l.price_per !== 1 ? (
        <div className="hint">{t("quotes.per", { n: l.price_per })}</div>
      ) : null}
      {/* the price for SAP: in EUR, per unit, discount taken off */}
      {l.net_price_eur !== null && (l.currency !== "EUR" || l.net_price_eur !== l.unit_price) ? (
        <div className="hint">{t("quotes.eurUnit", { price: money(l.net_price_eur) })}</div>
      ) : null}
    </>
  );
}

/** The link to the part made from the line, with its status. */
function PartCell({ partId, part }: { partId: string; part?: RecordOf<"parts"> }) {
  return (
    <>
      <a href={hrefFor("parts", partId)}>{part ? partLabel(part) : t("parts.open")}</a>
      {part ? (
        <div>
          <span className={`chip ${STATUS_CHIP[part.status]}`}>{statusLabel(part.status)}</span>
        </div>
      ) : null}
    </>
  );
}

export function QuoteLinesTable({
  lines,
  parts,
  canCreate,
  ticked,
  onTicked,
  sel,
  onSel,
}: {
  /** the lines to show (search and filter are applied) */
  lines: readonly QuoteLineRec[];
  /** the parts made from this quote, by id */
  parts: ReadonlyMap<string, RecordOf<"parts">>;
  canCreate: boolean;
  ticked: ReadonlySet<string>;
  onTicked: (ids: ReadonlySet<string>) => void;
  sel: string | null;
  onSel: (id: string) => void;
}) {
  // "tick all" takes the shown lines without a part
  const open = lines.filter((l) => !l.part_id);
  const tick = (id: string, on: boolean) => {
    const next = new Set(ticked);
    if (on) next.add(id);
    else next.delete(id);
    onTicked(next);
  };
  return (
    <table className="grid ref-grid quote-lines" data-testid="quote-lines">
      <thead>
        <tr>
          {canCreate ? (
            <th scope="col" className="sel-col">
              <input
                type="checkbox"
                aria-label={t("quotes.tickAll")}
                checked={open.length > 0 && open.every((l) => ticked.has(l.id))}
                disabled={!open.length}
                onChange={(e) => onTicked(new Set(e.target.checked ? open.map((l) => l.id) : []))}
              />
            </th>
          ) : null}
          <th scope="col" className="center">
            {t("quotes.col.pos")}
          </th>
          <th scope="col">{t("quotes.col.partNo")}</th>
          <th scope="col">{t("quotes.col.description")}</th>
          <th scope="col" className="center">
            {t("quotes.col.qty")}
          </th>
          <th scope="col" className="num">
            {t("quotes.col.price")}
          </th>
          <th scope="col">{t("quotes.col.part")}</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((l) => {
          const li = issuesOf(l.issues);
          return (
            <tr
              key={l.id}
              className={l.id === sel ? "selected" : undefined}
              aria-selected={l.id === sel}
              onClick={() => onSel(l.id)}
            >
              {canCreate ? (
                <td className="sel-col" onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    aria-label={t("quotes.tickLine", { pos: l.pos ?? "" })}
                    checked={ticked.has(l.id)}
                    disabled={!!l.part_id}
                    onChange={(e) => tick(l.id, e.target.checked)}
                  />
                </td>
              ) : null}
              <td className="center">
                <button
                  type="button"
                  className="link-btn"
                  aria-label={t("quotes.showLine", { pos: l.pos ?? "" })}
                  onClick={() => onSel(l.id)}
                >
                  {l.pos || t("common.dash")}
                </button>
              </td>
              <td className="nowrap">
                <div>{l.mfr_part_no}</div>
                {l.supplier_part_no && l.supplier_part_no !== l.mfr_part_no ? (
                  <div className="hint">{l.supplier_part_no}</div>
                ) : null}
              </td>
              <td className="quote-desc">
                <div>{l.description}</div>
                {li.length ? (
                  <Issues issues={li} />
                ) : (
                  <span className={`chip ${CHECK_CHIP[l.check] ?? "neutral"}`}>
                    {t(`quotes.check.${l.check}` as TextKey)}
                  </span>
                )}
              </td>
              <td className="center nowrap">
                <QtyCell qty={l.qty} moq={l.moq} unit={l.unit} />
              </td>
              <td className="num">
                <PriceCell line={l} />
              </td>
              <td className="quote-part">
                {l.part_id ? <PartCell partId={l.part_id} part={parts.get(l.part_id)} /> : null}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
