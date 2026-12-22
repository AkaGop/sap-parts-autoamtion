/** Quotes list and upload (M4.4): drop or choose PDF quotes and AT&S spare part lists; search and progress (M7.5). */
import { useCallback, useEffect, useState } from "react";
import { useApp } from "../../app/AppContext";
import { t, type TextKey } from "../../i18n/t";
import { ValidationError } from "../../repositories/errors";
import {
  archiveQuote,
  isArchived,
  issuesOf,
  listQuotes,
  matchesSearch,
  quoteLineIndex,
  QUOTE_ACCEPT,
  readQuoteFile,
  restoreQuote,
  takeQuotes,
  type Quote,
} from "../../services/quote-service";
import { quoteStages, type QuoteStage } from "../../domain/quote-stage";
import { worstLevel } from "../../domain/quotes/validate";
import { hrefFor } from "../../shell/routes";
import { useConfirm } from "../../ui/Confirm";
import { Icon } from "../../ui/Icon";
import { Empty, PageHead, Panel } from "../../ui/kit";
import { LoadFailed, errorText } from "../../ui/useLoad";
import { DropZone } from "../../ui/DropZone";
import { SegFilter } from "../../ui/SegFilter";
import { useToast } from "../../ui/Toasts";
import { StageChips } from "../parts/QuoteBoard";
import { LEVEL_CHIP, money, quoteTitle } from "./quote-format";
import { useDeleteQuote } from "./use-delete-quote";

export function QuotesList() {
  const { ds, can, access } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const deleteQuote = useDeleteQuote();
  const [rows, setRows] = useState<Quote[] | null>(null);
  const [index, setIndex] = useState<Map<string, { created: number; toCheck: number; text: string }>>(
    new Map(),
  );
  const [search, setSearch] = useState("");
  const [stages, setStages] = useState<Map<string, QuoteStage>>(new Map());
  const [show, setShow] = useState<"active" | "archived">("active");
  const [busy, setBusy] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const reload = useCallback(
    () =>
      Promise.all([listQuotes(ds), quoteLineIndex(ds), ds.repo("parts").all()]).then(
        ([r, idx, parts]) => {
          setStages(quoteStages(parts));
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
  const inView = (rows ?? []).filter((q) => isArchived(q) === (show === "archived"));
  const shown = inView.filter(
    (q) =>
      !search.trim() ||
      matchesSearch(
        `${q.supplier_name ?? ""} ${q.supplier_no ?? ""} ${q.quote_no ?? ""} ${q.file_name} ${index.get(q.id)?.text ?? ""}`,
        search,
      ),
  );
  const archived = (rows ?? []).filter(isArchived).length;

  async function setArchive(q: Quote, on: boolean) {
    const s = stages.get(q.id);
    if (on && s?.parts && !s.done) {
      const left = s.parts - s.created.length - s.duplicate.length;
      const ok = await confirm({
        message: t("quotes.archiveOpen", { count: left }),
        action: t("quotes.archive"),
      });
      if (!ok) return;
    }
    try {
      const user = access.email || "local";
      await (on ? archiveQuote : restoreQuote)(ds, q, { can, user });
      toast("success", t(on ? "quotes.archived" : "quotes.restored", { name: quoteTitle(q) }));
      await reload();
    } catch (e) {
      toast("error", errorText(e));
    }
  }

  async function remove(q: Quote) {
    if (await deleteQuote(q)) await reload();
  }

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
        const { quotes: qs, again } = await takeQuotes(ds, read, can, today);
        saved.push(...qs);
        if (again) {
          toast(
            "info",
            t(qs.some(isArchived) ? "quotes.againArchived" : "quotes.again", { name: read.name }),
          );
          continue;
        }
        const lines = qs.reduce((n, q) => n + (q.line_count ?? 0), 0);
        toast("success", t("quotes.read", { name: read.name, quotes: qs.length, lines }));
      } catch (e) {
        if (!(e instanceof ValidationError)) throw e;
        msgs.push(`${f.name}: ${e.issues.map((i) => i.message).join(" ")}`);
      }
    }
    setBusy("");
    setErrors(msgs);
    if (saved.length === 1 && !msgs.length) window.location.hash = hrefFor("quotes", saved[0]!.id);
    else await reload();
  }

  return (
    <>
      <PageHead title={t("nav.quotes")} sub={t("page.quotes.sub")} />
      {canUpload ? (
        <DropZone
          id="quote-file"
          testId="quote-drop"
          title={busy || t("quotes.dropTitle")}
          hint={t("quotes.dropHint")}
          chooseLabel={t("quotes.choose")}
          accept={QUOTE_ACCEPT}
          multiple
          busy={!!busy}
          onFiles={upload}
        />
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
      <Panel title={t("quotes.listTitle", { count: shown.length })} icon="inbox">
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
                options={[
                  { value: "active" as const, label: t("quotes.show.active") },
                  { value: "archived" as const, label: t("quotes.show.archivedCount", { count: archived }) },
                ]}
              />
            </div>
            {!shown.length ? (
              <p className="hint">
                {t(
                  inView.length
                    ? "quotes.noQuoteMatch"
                    : show === "archived"
                      ? "quotes.noArchived"
                      : "quotes.noActive",
                )}
              </p>
            ) : (
              <div className="table-wrap">
                <table className="grid ref-grid quotes-table" data-testid="quotes-table">
                  <thead>
                    <tr>
                      <th scope="col">{t("quotes.col.id")}</th>
                      <th scope="col">{t("quotes.col.date")}</th>
                      <th scope="col" className="num">
                        {t("quotes.col.total")}
                      </th>
                      <th scope="col" className="center">
                        {t("quotes.col.lineCount")}
                      </th>
                      <th scope="col">{t("board.stage")}</th>
                      {canUpload ? (
                        <th scope="col">
                          <span className="sr-only">{t("sap.col.actions")}</span>
                        </th>
                      ) : null}
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((q) => {
                      const lvl = worstLevel(issuesOf(q.issues));
                      const toCheck = index.get(q.id)?.toCheck ?? 0;
                      return (
                        <tr key={q.id}>
                          <td>
                            <a className="row-title" href={hrefFor("quotes", q.id)}>
                              {quoteTitle(q)}
                            </a>
                            <div className="hint">{q.file_name}</div>
                            {toCheck ? (
                              <span className="chip warning">
                                {t("quotes.linesToCheck", { count: toCheck })}
                              </span>
                            ) : lvl ? (
                              <span className={`chip ${LEVEL_CHIP[lvl]}`}>
                                {t(`quotes.level.${lvl}` as TextKey)}
                              </span>
                            ) : null}
                          </td>
                          <td className="nowrap">{q.quote_date ?? ""}</td>
                          <td className="num">{money(q.net_total, q.currency)}</td>
                          <td className="center">{q.line_count ?? 0}</td>
                          <td data-testid="quote-stage">
                            <StageChips stage={stages.get(q.id)} />
                          </td>
                          {canUpload ? (
                            <td className="row-actions nowrap">
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => void setArchive(q, !isArchived(q))}
                              >
                                <Icon name={isArchived(q) ? "restore" : "archive"} size={14} />
                                {t(isArchived(q) ? "quotes.restore" : "quotes.archive")}
                              </button>
                              <button type="button" className="btn btn-sm" onClick={() => void remove(q)}>
                                <Icon name="trash" size={14} />
                                {t("common.delete")}
                              </button>
                            </td>
                          ) : null}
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
