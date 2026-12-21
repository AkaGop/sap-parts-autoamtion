/**
 * One quote (M4.4): header, document checks, the parts read from it with their checks and the file with the part
 * highlighted. M7.5: search, filter by result with counts, summary line, centred short columns.
 */
import { useEffect, useMemo, useState } from "react";
import { useConfirm } from "../../ui/Confirm";
import { useApp } from "../../app/AppContext";
import { quoteStage } from "../../domain/quote-stage";
import type { QuoteIssue } from "../../domain/quotes/validate";
import { t, type TextKey } from "../../i18n/t";
import {
  archiveQuote,
  type CreatedFromQuote,
  deleteQuote,
  isArchived,
  issuesOf,
  matchesSearch,
  quoteFile,
  quoteLines,
  restoreQuote,
  type Quote,
  type QuoteLineRec,
  type SourceArea,
} from "../../services/quote-service";
import { getSetting } from "../../services/settings-service";
import { askToFill } from "../parts/fill-request";
import { hrefFor } from "../../shell/routes";
import { downloadBlob } from "../../ui/download";
import { Icon } from "../../ui/Icon";
import { Empty, PageHead, Panel } from "../../ui/kit";
import { LoadFailed, errorText } from "../../ui/useLoad";
import { SegFilter } from "../../ui/SegFilter";
import { useToast } from "../../ui/Toasts";
import { partLabel, STATUS_CHIP, statusLabel, writeNav } from "../parts/part-format";
import { StageChips } from "../parts/QuoteBoard";
import { CreatePartsDialog } from "./CreatePartsDialog";
import type { RecordOf } from "../../domain/types";
import { PdfView } from "./PdfView";
import { CHECK_CHIP, LEVEL_CHIP, money, qtyText, quoteTitle } from "./quote-format";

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

function Issues({ issues }: { issues: readonly QuoteIssue[] }) {
  return (
    <ul className="issue-list">
      {issues.map((i) => (
        <li key={i.code + i.message}>
          <span className={`chip ${LEVEL_CHIP[i.level]}`}>{t(`quotes.level.${i.level}` as TextKey)}</span>
          <span>{i.message}</span>
        </li>
      ))}
    </ul>
  );
}

/** Result values in the order of the filter buttons. */
const RESULTS = ["OK", "CHECK", "ERROR", "IN_SAP", "NOTE"] as const;
type ResultFilter = "all" | (typeof RESULTS)[number];

export function QuoteDetail({ id }: { id: string }) {
  const { ds, can, access } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const [quote, setQuote] = useState<Quote | null | undefined>(undefined);
  const [lines, setLines] = useState<QuoteLineRec[]>([]);
  // the parts made from this quote, by id (decision 74: the internal id is not shown)
  const [parts, setParts] = useState<Map<string, RecordOf<"parts">>>(new Map());
  const [busy, setBusy] = useState(false);
  // undefined = still reading, null = the quote has no file any more
  const [file, setFile] = useState<{ name: string; mime: string; bytes: Uint8Array } | null | undefined>();
  const [sel, setSel] = useState<string | null>(null);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [creating, setCreating] = useState(false);
  /** setting "After the PDF": the ticked lines go to the table on Parts, or into an Excel */
  const [inApp, setInApp] = useState(true);
  const [result, setResult] = useState<CreatedFromQuote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [search, setSearch] = useState("");
  const [result_, setResultFilter] = useState<ResultFilter>("all");
  useEffect(() => {
    let live = true;
    // the parts only label the "Part" links: if they cannot be read, the links say "Open"
    ds.repo("parts")
      .all({ quote_id: id } as never)
      .then((ps) => live && setParts(new Map(ps.map((p) => [p.id, p]))))
      .catch(() => undefined);
    Promise.all([ds.repo("quotes").get(id), quoteLines(ds, id), getSetting<string>(ds, "workflow.fillIn")])
      .then(async ([q, ls, fillIn]) => {
        if (!live) return;
        setInApp(fillIn !== "EXCEL");
        setQuote(q);
        setLines(ls);
        setSel(ls[0]?.id ?? null);
        const f = q?.content ? await quoteFile(ds, id) : null;
        if (live) setFile(f ?? null);
      })
      .catch((e: unknown) => live && setError(errorText(e)));
    return () => {
      live = false;
    };
  }, [ds, id, reload]);
  const canCreate = can("parts.create");
  const visible = lines.filter(
    (l) =>
      (result_ === "all" || l.check === result_) &&
      (!search.trim() ||
        matchesSearch(
          `${l.pos ?? ""} ${l.mfr_part_no ?? ""} ${l.supplier_part_no ?? ""} ${l.description ?? ""}`,
          search,
        )),
  );
  // "tick all" takes the visible parts not created yet
  const open = visible.filter((l) => !l.part_id);
  const countOf = (c: string) => lines.filter((l) => l.check === c).length;
  const tick = (id: string, on: boolean) =>
    setTicked((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  // the way through the parts of this quote on the part page (Part 3 of 9, Save and next)
  useEffect(() => {
    const own = lines.flatMap((l) => (l.part_id ? (parts.get(l.part_id) ?? []) : []));
    if (own.length) writeNav(own.map((p) => ({ id: p.id, s: p.status })));
  }, [lines, parts]);
  const done = async (r: CreatedFromQuote, file?: string) => {
    setResult(r);
    setTicked(new Set());
    setLines(await quoteLines(ds, id));
    setParts((m) => new Map([...m, ...r.created.map((c) => [c.part.id, c.part] as const)]));
    if (file) toast("success", t("toFill.linesDone", { count: r.created.length, file }));
  };
  const setArchive = async (q: Quote, on: boolean) => {
    const open = quoteStage([...parts.values()]);
    if (on && open.parts && !open.done) {
      const left = open.parts - open.created.length - open.duplicate.length;
      const msg = t("quotes.archiveOpen", { count: left });
      if (!(await confirm({ message: msg, action: t("quotes.archive") }))) return;
    }
    setBusy(true);
    try {
      const user = access.email || "local";
      const saved = on ? await archiveQuote(ds, q, { can, user }) : await restoreQuote(ds, q, { can, user });
      setQuote(saved);
      toast("success", t(on ? "quotes.archived" : "quotes.restored", { name: quoteTitle(q) }));
    } catch (e) {
      toast("error", errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const selected = useMemo(() => lines.find((l) => l.id === sel) ?? null, [lines, sel]);

  const back = (
    <a className="btn btn-sm" href={hrefFor("quotes")}>
      <Icon name="chevron_left" size={14} />
      {t("quotes.back")}
    </a>
  );
  if (error)
    return (
      <>
        {back}
        <LoadFailed
          error={error}
          retry={() => {
            setError(null);
            setReload((n) => n + 1);
          }}
        />
      </>
    );
  if (quote === undefined) return <p className="hint">{t("common.loading")}</p>;
  if (quote === null)
    return (
      <>
        <PageHead title={t("nav.quotes")}>{back}</PageHead>
        <Empty icon="search" title={t("quotes.notFound")} />
      </>
    );
  const docIssues = issuesOf(quote.issues);
  const isPdf = quote.kind === "pdf";
  const fields: [TextKey, string][] = [
    [
      "quotes.f.supplier",
      [quote.supplier_name, quote.supplier_no ? `(${quote.supplier_no})` : ""].join(" ").trim(),
    ],
    ["quotes.f.quoteNo", quote.quote_no ?? ""],
    ["quotes.f.date", quote.quote_date ?? ""],
    [
      "quotes.f.validUntil",
      [quote.valid_until ?? "", quote.validity_text ? `(${quote.validity_text})` : ""].join(" ").trim(),
    ],
    ["quotes.f.currency", quote.currency ?? ""],
    ["quotes.f.net", money(quote.net_total, quote.currency)],
    [
      "quotes.f.vat",
      quote.vat_amount !== null
        ? `${quote.vat_rate ?? ""} % · ${money(quote.vat_amount, quote.currency)}`
        : "",
    ],
    ["quotes.f.final", money(quote.final_amount, quote.currency)],
    ["quotes.f.minOrder", money(quote.min_order_amount, quote.currency)],
    ["quotes.f.payment", quote.payment_terms ?? ""],
    ["quotes.f.incoterms", quote.incoterms ?? ""],
    ["quotes.f.inquiry", quote.inquiry_ref ?? ""],
    ["quotes.f.layout", quote.layout ?? ""],
  ];

  return (
    <>
      <PageHead
        title={quoteTitle(quote)}
        sub={
          <>
            {quote.file_name}
            <div className="quote-stage-line" data-testid="quote-stage">
              {isArchived(quote) ? (
                <span className="chip neutral">{t("quotes.show.archived")}</span>
              ) : (
                <StageChips stage={quoteStage([...parts.values()])} />
              )}
            </div>
          </>
        }
      >
        {back}
        {file ? (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => downloadBlob(new Blob([file.bytes as BlobPart], { type: file.mime }), file.name)}
          >
            <Icon name="download" size={14} />
            {t("quotes.download")}
          </button>
        ) : null}
        {can("quotes.upload") ? (
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy}
            onClick={() => void setArchive(quote, !isArchived(quote))}
          >
            <Icon name={isArchived(quote) ? "restore" : "archive"} size={14} />
            {t(isArchived(quote) ? "quotes.restore" : "quotes.archive")}
          </button>
        ) : null}
        {can("quotes.upload") ? (
          <button
            type="button"
            className="btn btn-sm"
            onClick={async () => {
              const msg = t("quotes.deleteConfirm", { name: quoteTitle(quote) });
              if (!(await confirm({ message: msg, action: t("common.delete"), danger: true }))) return;
              void deleteQuote(ds, quote, can).then(() => {
                toast("success", t("quotes.deleted", { name: quoteTitle(quote) }));
                window.location.hash = hrefFor("quotes");
              });
            }}
          >
            <Icon name="trash" size={14} />
            {t("common.delete")}
          </button>
        ) : null}
      </PageHead>
      <div className="quote-top">
        <Panel title={t("quotes.headTitle")} icon="info">
          <dl className="quote-fields" data-testid="quote-fields">
            {fields
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k}>
                  <dt>{t(k)}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
          </dl>
        </Panel>
        <Panel title={t("quotes.docChecks", { count: docIssues.length })} icon="alert">
          <div data-testid="quote-issues">
            {docIssues.length ? <Issues issues={docIssues} /> : <p className="hint">{t("quotes.docOk")}</p>}
            {(quote.notes ?? []).length ? (
              <details className="quote-notes">
                <summary>{t("quotes.readerNotes", { count: (quote.notes ?? []).length })}</summary>
                <ul>
                  {(quote.notes ?? []).map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
        </Panel>
      </div>
      <div className={isPdf ? "quote-review" : undefined}>
        <Panel
          title={t("quotes.linesTitle", { count: lines.length })}
          icon="lots"
          actions={
            canCreate && open.length ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!ticked.size}
                data-testid="quote-create"
                onClick={() => {
                  if (!inApp) return setCreating(true);
                  askToFill({ quoteId: quote.id, lineIds: ticked });
                  window.location.hash = hrefFor("parts");
                }}
              >
                <Icon name={inApp ? "grid" : "download"} size={14} />
                {t(inApp ? "quotes.fillParts" : "quotes.excelParts", { count: ticked.size })}
              </button>
            ) : null
          }
        >
          {result ? (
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
          ) : null}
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
                  value={result_}
                  onChange={setResultFilter}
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
                          onChange={(e) => setTicked(new Set(e.target.checked ? open.map((l) => l.id) : []))}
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
                  {visible.map((l) => {
                    const li = issuesOf(l.issues);
                    return (
                      <tr
                        key={l.id}
                        className={l.id === sel ? "selected" : undefined}
                        aria-selected={l.id === sel}
                        onClick={() => setSel(l.id)}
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
                            onClick={() => setSel(l.id)}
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
                          {l.unit_price === null ? <Missing /> : money(l.unit_price, l.currency)}
                          {l.price_per && l.price_per !== 1 ? (
                            <div className="hint">{t("quotes.per", { n: l.price_per })}</div>
                          ) : null}
                          {/* the price for SAP: in EUR, per unit, discount taken off */}
                          {l.net_price_eur !== null &&
                          (l.currency !== "EUR" || l.net_price_eur !== l.unit_price) ? (
                            <div className="hint">
                              {t("quotes.eurUnit", { price: money(l.net_price_eur) })}
                            </div>
                          ) : null}
                        </td>
                        <td className="quote-part">
                          {l.part_id ? (
                            <>
                              <a href={hrefFor("parts", l.part_id)}>
                                {parts.has(l.part_id) ? partLabel(parts.get(l.part_id)!) : t("parts.open")}
                              </a>
                              {parts.has(l.part_id) ? (
                                <div>
                                  <span className={`chip ${STATUS_CHIP[parts.get(l.part_id)!.status]}`}>
                                    {statusLabel(parts.get(l.part_id)!.status)}
                                  </span>
                                </div>
                              ) : null}
                            </>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
        {isPdf ? (
          <Panel title={t("quotes.fileTitle")} icon="folder">
            {file ? (
              <PdfView bytes={file.bytes} area={(selected?.source_area as SourceArea | null) ?? null} />
            ) : (
              <p className="hint">{t(file === null ? "quotes.noFile" : "common.loading")}</p>
            )}
            {selected && !selected.source_area ? <p className="hint">{t("quotes.notLocated")}</p> : null}
          </Panel>
        ) : null}
      </div>
      {creating ? (
        <CreatePartsDialog
          quoteId={quote.id}
          lines={lines.filter((l) => ticked.has(l.id))}
          onClose={() => setCreating(false)}
          onDone={(r, f) => void done(r, f)}
        />
      ) : null}
    </>
  );
}
