/** Quotes list and upload (M4.4): drop or choose PDF quotes and AT&S spare part lists; search and progress (M7.5). */
import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { useApp } from "../../app/AppContext";
import { t, type TextKey } from "../../i18n/t";
import { ValidationError } from "../../repositories/errors";
import {
  issuesOf,
  listQuotes,
  matchesSearch,
  quoteLineIndex,
  QUOTE_ACCEPT,
  readQuoteFile,
  saveQuotes,
  type Quote,
} from "../../services/quote-service";
import { worstLevel } from "../../domain/quotes/validate";
import { hrefFor } from "../../shell/routes";
import { Icon } from "../../ui/Icon";
import { Empty, PageHead, Panel } from "../../ui/kit";
import { LoadFailed, errorText } from "../../ui/useLoad";
import { SegFilter } from "../../ui/SegFilter";
import { useToast } from "../../ui/Toasts";
import { LEVEL_CHIP, money } from "./quote-format";

export function QuotesList() {
  const { ds, can } = useApp();
  const toast = useToast();
  const [rows, setRows] = useState<Quote[] | null>(null);
  const [index, setIndex] = useState<Map<string, { created: number; text: string }>>(new Map());
  const [search, setSearch] = useState("");
  const [show, setShow] = useState<"all" | "open" | "done">("all");
  const [busy, setBusy] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const reload = useCallback(
    () =>
      Promise.all([listQuotes(ds), quoteLineIndex(ds)]).then(
        ([r, idx]) => {
          setLoadError(null);
          setIndex(idx);
          setRows(r);
        },
        (e: unknown) => setLoadError(errorText(e)),
      ),
    [ds],
  );
  useEffect(() => {
    void reload();
  }, [reload]);
  const canUpload = can("quotes.upload");
  const doneOf = (q: Quote) => index.get(q.id)?.created ?? 0;
  const isDone = (q: Quote) => (q.line_count ?? 0) > 0 && doneOf(q) >= (q.line_count ?? 0);
  const shown = (rows ?? []).filter(
    (q) =>
      (show === "all" || (show === "done" ? isDone(q) : !isDone(q))) &&
      (!search.trim() ||
        matchesSearch(
          `${q.id} ${q.supplier_name ?? ""} ${q.supplier_no ?? ""} ${q.quote_no ?? ""} ${q.file_name} ${index.get(q.id)?.text ?? ""}`,
          search,
        )),
  );

  async function upload(files: File[]) {
    if (!files.length) return;
    setErrors([]);
    const msgs: string[] = [];
    const saved: Quote[] = [];
    const { pdfjs } = await import("../../services/pdfjs-browser");
    for (const f of files) {
      setBusy(t("quotes.reading", { name: f.name }));
      try {
        const today = new Date();
        const read = await readQuoteFile(
          { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) },
          { pdfjs, today },
        );
        const qs = await saveQuotes(ds, read, can, today);
        saved.push(...qs);
        const lines = qs.reduce((n, q) => n + (q.line_count ?? 0), 0);
        toast("success", t("quotes.read", { name: read.name, quotes: qs.length, lines }));
      } catch (e) {
        if (!(e instanceof ValidationError)) throw e;
        msgs.push(`${f.name}: ${e.issues.map((i) => i.message).join(" ")}`);
      }
    }
    setBusy("");
    setErrors(msgs);
    if (input.current) input.current.value = "";
    if (saved.length === 1 && !msgs.length) window.location.hash = hrefFor("quotes", saved[0]!.id);
    else await reload();
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (canUpload && !busy) void upload(Array.from(e.dataTransfer.files));
  };

  return (
    <>
      <PageHead title={t("nav.quotes")} sub={t("page.quotes.sub")} />
      {canUpload ? (
        <div
          className={`drop-zone${over ? " over" : ""}`}
          data-testid="quote-drop"
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
        >
          <Icon name="download" size={28} />
          <div>
            <strong>{busy || t("quotes.dropTitle")}</strong>
            <p className="hint">{t("quotes.dropHint")}</p>
          </div>
          <label className="btn btn-primary" htmlFor="quote-file" aria-disabled={busy ? true : undefined}>
            <Icon name="plus" size={14} />
            {t("quotes.choose")}
          </label>
          <input
            ref={input}
            id="quote-file"
            className="sr-only"
            type="file"
            accept={QUOTE_ACCEPT}
            multiple
            disabled={!!busy}
            onChange={(e) => void upload(Array.from(e.target.files ?? []))}
          />
        </div>
      ) : (
        <p className="hint">{t("quotes.noRight")}</p>
      )}
      {errors.length ? (
        <div className="form-error" role="alert">
          {errors.map((m) => (
            <p key={m}>{m}</p>
          ))}
        </div>
      ) : null}
      <Panel title={t("quotes.listTitle", { count: rows?.length ?? 0 })} icon="inbox">
        {loadError && !rows ? (
          <LoadFailed error={loadError} retry={() => void reload()} />
        ) : !rows ? (
          <p className="hint">{t("common.loading")}</p>
        ) : !rows.length ? (
          <Empty icon="inbox" title={t("quotes.none")} text={t("quotes.noneHint")} />
        ) : (
          <>
            <div className="parts-tools">
              <input
                type="search"
                className="profile-search"
                aria-label={t("quotes.searchList")}
                placeholder={t("quotes.searchList")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <SegFilter
                name="quotes-show"
                label={t("quotes.showLabel")}
                value={show}
                onChange={setShow}
                options={(["all", "open", "done"] as const).map((v) => ({
                  value: v,
                  label: t(`quotes.show.${v}`),
                }))}
              />
            </div>
            {!shown.length ? (
              <p className="hint">{t("quotes.noQuoteMatch")}</p>
            ) : (
              <div className="table-wrap">
                <table className="grid ref-grid" data-testid="quotes-table">
                  <thead>
                    <tr>
                      <th scope="col">{t("quotes.col.id")}</th>
                      <th scope="col">{t("quotes.col.supplier")}</th>
                      <th scope="col">{t("quotes.col.quoteNo")}</th>
                      <th scope="col">{t("quotes.col.date")}</th>
                      <th scope="col">{t("quotes.col.validUntil")}</th>
                      <th scope="col" className="num">
                        {t("quotes.col.total")}
                      </th>
                      <th scope="col" className="center">
                        {t("quotes.col.lines")}
                      </th>
                      <th scope="col" className="center">
                        {t("quotes.col.progress")}
                      </th>
                      <th scope="col">{t("quotes.col.checks")}</th>
                      <th scope="col">{t("quotes.col.file")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((q) => {
                      const lvl = worstLevel(issuesOf(q.issues));
                      return (
                        <tr key={q.id}>
                          <td className="nowrap">
                            <a href={hrefFor("quotes", q.id)}>{q.id}</a>
                          </td>
                          <td>
                            {q.supplier_name || t("common.dash")}
                            {q.supplier_no ? <span className="hint supplier-no">{q.supplier_no}</span> : null}
                          </td>
                          <td>{q.quote_no}</td>
                          <td className="nowrap">{q.quote_date ?? ""}</td>
                          <td className="nowrap">{q.valid_until ?? ""}</td>
                          <td className="num">{money(q.net_total, q.currency)}</td>
                          <td className="center">{q.line_count ?? 0}</td>
                          <td className="center nowrap" data-testid="quote-progress">
                            <span className={`chip ${isDone(q) ? "ok" : "neutral"}`}>
                              {t("quotes.progress", { done: doneOf(q), total: q.line_count ?? 0 })}
                            </span>
                          </td>
                          <td>
                            {q.check_count ? (
                              <span className="chip warning">
                                {t("quotes.linesToCheck", { count: q.check_count })}
                              </span>
                            ) : null}
                            {lvl ? (
                              <span className={`chip ${LEVEL_CHIP[lvl]}`}>
                                {t(`quotes.level.${lvl}` as TextKey)}
                              </span>
                            ) : null}
                          </td>
                          <td className="hint">{q.file_name}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </Panel>
    </>
  );
}
