/**
 * The lines of a quote with search and filter. The ticked lines go to the fill table on Parts, or into an Excel
 * (setting "After the PDF").
 */
import { useState } from "react";
import { useApp } from "../../app/AppContext";
import type { RecordOf } from "../../domain/types";
import { t } from "../../i18n/t";
import {
  matchesSearch,
  partsOfLines,
  type CreatedFromQuote,
  type Quote,
  type QuoteLineRec,
} from "../../services/quote-service";
import { hrefFor } from "../../shell/routes";
import { Icon } from "../../ui/Icon";
import { Panel } from "../../ui/kit";
import { SegFilter } from "../../ui/SegFilter";
import { useToast } from "../../ui/Toasts";
import { errorText } from "../../ui/useLoad";
import { askToFill } from "../parts/fill-request";
import { partLabel } from "../parts/part-format";
import { QuoteLinesDialog, type LinesDone } from "../parts/QuoteLinesDialog";
import { QuoteLinesTable } from "./QuoteLinesTable";

/** Result values in the order of the filter buttons. */
const RESULTS = ["OK", "CHECK", "ERROR", "IN_SAP", "NOTE"] as const;
type ResultFilter = "all" | (typeof RESULTS)[number];

/** What came out of the last Excel: the new parts, and the lines that gave none. */
function CreateResult({ result }: { result: CreatedFromQuote }) {
  return (
    <div className="create-result" role="status" data-testid="create-result">
      {result.created.length ? (
        <p>
          {t("quotes.createdList")}{" "}
          {result.created.map((c, i) => (
            <span key={c.part.id}>
              {i ? ", " : ""}
              <a href={hrefFor("parts", c.part.id)}>{partLabel(c.part)}</a>
            </span>
          ))}
        </p>
      ) : null}
      {result.skipped.length ? (
        <ul>
          {result.skipped.map((s) => (
            <li key={s.line_id}>{t("quotes.skippedLine", { pos: s.pos, reason: s.reason })}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function QuoteLinesPanel({
  quote,
  lines,
  parts,
  inApp,
  sel,
  onSel,
  onCreated,
}: {
  quote: Quote;
  lines: readonly QuoteLineRec[];
  /** the parts made from this quote, by id */
  parts: ReadonlyMap<string, RecordOf<"parts">>;
  /** false: the ticked lines go into an Excel */
  inApp: boolean;
  sel: string | null;
  onSel: (id: string) => void;
  onCreated: (r: CreatedFromQuote) => void;
}) {
  const { ds, can } = useApp();
  const toast = useToast();
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ResultFilter>("all");
  /** the Excel window is open: the part each line has already */
  const [picking, setPicking] = useState<ReadonlyMap<string, RecordOf<"parts">> | null>(null);
  const [result, setResult] = useState<CreatedFromQuote | null>(null);

  const visible = lines.filter(
    (l) =>
      (filter === "all" || l.check === filter) &&
      (!search.trim() ||
        matchesSearch(
          `${l.pos ?? ""} ${l.mfr_part_no ?? ""} ${l.supplier_part_no ?? ""} ${l.description ?? ""}`,
          search,
        )),
  );
  const canCreate = can("parts.create");
  const countOf = (c: string) => lines.filter((l) => l.check === c).length;
  const take = () => {
    if (inApp) {
      askToFill({ quoteId: quote.id, lineIds: ticked });
      window.location.hash = hrefFor("parts");
    } else partsOfLines(ds, lines).then(setPicking, (e: unknown) => toast("error", errorText(e)));
  };
  const done = (r: LinesDone) => {
    setResult(r.created);
    setTicked(new Set());
    onCreated(r.created);
    const count = r.created.created.length + r.again.length;
    if (r.file) toast("success", t("toFill.linesDone", { count, file: r.file }));
  };

  return (
    <Panel
      title={t("quotes.linesTitle", { count: lines.length })}
      icon="lots"
      actions={
        canCreate && visible.some((l) => !l.part_id) ? (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!ticked.size}
            data-testid="quote-create"
            onClick={take}
          >
            <Icon name={inApp ? "grid" : "download"} size={14} />
            {t(inApp ? "quotes.fillParts" : "quotes.excelParts", { count: ticked.size })}
          </button>
        ) : null
      }
    >
      {result ? <CreateResult result={result} /> : null}
      {lines.length ? (
        <>
          <p className="quote-summary" data-testid="quote-summary">
            {t("quotes.summary", {
              total: lines.length,
              ok: countOf("OK"),
              check: countOf("CHECK") + countOf("ERROR"),
              created: lines.filter((l) => l.part_id).length,
            })}
          </p>
          <div className="parts-tools">
            <input
              type="search"
              className="profile-search"
              aria-label={t("quotes.search")}
              placeholder={t("quotes.search")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <SegFilter
              name="quote-result"
              label={t("quotes.resultLabel")}
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all" as ResultFilter, label: t("quotes.filterAll", { count: lines.length }) },
                ...RESULTS.map((c) => ({
                  value: c as ResultFilter,
                  label: t("quotes.filterLevel", { label: t(`quotes.check.${c}`), count: countOf(c) }),
                  disabled: !countOf(c),
                })),
              ]}
            />
          </div>
        </>
      ) : null}
      {!lines.length ? (
        <p className="hint">{t("quotes.noLines")}</p>
      ) : !visible.length ? (
        <p className="hint">{t("quotes.noMatch")}</p>
      ) : (
        <div className="table-wrap">
          <QuoteLinesTable
            lines={visible}
            parts={parts}
            canCreate={canCreate}
            ticked={ticked}
            onTicked={setTicked}
            sel={sel}
            onSel={onSel}
          />
        </div>
      )}
      {picking ? (
        <QuoteLinesDialog
          quote={quote}
          lines={lines}
          parts={picking}
          start={ticked}
          onClose={() => setPicking(null)}
          onDone={done}
        />
      ) : null}
    </Panel>
  );
}
