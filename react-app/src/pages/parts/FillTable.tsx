/**
 * The fill table (M9.14, decision 102): the parts of one quote with only the cells that are still to fill. Nothing is
 * saved before Save or Save and get text file; after that the parts wait in To fill or are ready for SAP.
 */
import { memo, useCallback, useState } from "react";
import { useApp } from "../../app/AppContext";
import { checkForm, fillFields, openFields, SAME_FOR_ALL } from "../../domain/fill-table";
import type { PartCheck } from "../../domain/part-checks";
import { changedFields, PART_FIELD_DEFS, setField, toForm, type FormValues } from "../../domain/part-form";
import { SAP_SYSTEMS } from "../../domain/schema";
import type { RecordOf } from "../../domain/types";
import { t } from "../../i18n/t";
import { ValidationError } from "../../repositories/errors";
import { saveFillRows, type FillSource, type FillSources } from "../../services/fill-service";
import type { PartLists } from "../../services/part-rules";
import { issuesOf, type Quote } from "../../services/quote-service";
import { fieldShort } from "../../services/to-fill-service";
import { useConfirm } from "../../ui/Confirm";
import { Icon } from "../../ui/Icon";
import { Panel } from "../../ui/kit";
import { useToast } from "../../ui/Toasts";
import { useLeaveGuard } from "../../ui/useLeaveGuard";
import { errorText } from "../../ui/useLoad";
import { quoteTitle } from "../quotes/quote-format";
import { partLabel, statusLabel } from "./part-format";
import { PartFieldHelp, PartFieldInput, PartFieldLists } from "./PartFieldInput";

type Part = RecordOf<"parts">;
const WIDE = new Set(["desc_en", "desc_de", "class_name", "use_for", "manufacturer_no", "material_group"]);

interface Row {
  src: FillSource;
  part: Part | null;
  /** as last saved, or as read from the quote */
  saved: FormValues;
  form: FormValues;
  check: PartCheck;
  open: ReadonlySet<string>;
  ticked: boolean;
}

const errorsOf = (check: PartCheck) => check.issues.filter((i) => i.level === "error");
const todoOf = (row: Row) => new Set(errorsOf(row.check).map((i) => i.field)).size;
const withForm = (row: Row, form: FormValues, lists: PartLists): Row => {
  const check = checkForm(form, lists.rules);
  return { ...row, form, check, open: openFields(check, row.open) };
};

/** All parts are ticked; once some were saved, the lines nobody took stay out unless they are ticked. */
function firstRows(sources: readonly FillSource[], lists: PartLists): Row[] {
  const started = sources.some((s) => s.part);
  return sources.map((src) => {
    const form = toForm(src.values);
    const check = checkForm(form, lists.rules);
    const ticked = !started || !!src.part;
    return { src, part: src.part, saved: form, form, check, open: openFields(check), ticked };
  });
}

function Cell({
  row,
  field,
  lists,
  busy,
  onChange,
}: {
  row: Row;
  field: string;
  lists: PartLists;
  busy: boolean;
  onChange: (key: string, change: (f: FormValues) => FormValues) => void;
}) {
  const issues = row.check.issues.filter((i) => i.field === field);
  const id = `ft-${row.src.key}-${field}`;
  const props = {
    field,
    id,
    form: row.form,
    issues,
    lists,
    source: row.src.values.src_desc,
    disabled: busy,
    label: `${fieldShort(field)}: ${partLabel(row.form)}`,
    onChange: (change: (f: FormValues) => FormValues) => onChange(row.src.key, change),
  };
  // an empty cell is only yellow; words are for what is wrong
  const messages = issues.filter(
    (i) => !["required", "use_for_empty", "de_suggested", "en_suggested"].includes(i.code),
  );
  return (
    <>
      <PartFieldInput {...props} />
      <PartFieldHelp {...props} compact />
      <div id={`${id}-msg`} className="pf-msgs">
        {messages.map((i) => (
          <span key={i.message} className={i.level === "error" ? "error" : "warn-text"}>
            {i.message}
          </span>
        ))}
        {row.check.notes
          .filter((n) => n.field === field)
          .map((n) => (
            <span key={n.text} className="hint">
              {n.text}
            </span>
          ))}
      </div>
    </>
  );
}

const RowView = memo(function RowView({
  row,
  fieldList,
  all,
  system,
  lists,
  busy,
  onChange,
  onTick,
}: {
  row: Row;
  /** the columns as one text, so an unchanged row is not drawn again */
  fieldList: string;
  all: boolean;
  system: string;
  lists: PartLists;
  busy: boolean;
  onChange: (key: string, change: (f: FormValues) => FormValues) => void;
  onTick: (key: string, on: boolean) => void;
}) {
  const fields = fieldList ? fieldList.split(" ") : [];
  const name = partLabel(row.form);
  const todo = todoOf(row);
  const line = row.src.line;
  const doubts = line ? issuesOf(line.issues) : [];
  return (
    <tr className={row.ticked ? undefined : "fill-off"} data-todo={row.ticked ? todo : undefined}>
      <th scope="row" className="fill-part">
        <label className="fill-name">
          <input
            type="checkbox"
            aria-label={t("table.tick", { name })}
            checked={row.ticked}
            disabled={busy}
            onChange={(e) => onTick(row.src.key, e.target.checked)}
          />
          <span>
            {name}
            <span className="hint">
              {[
                line?.pos ? t("table.pos", { pos: line.pos }) : "",
                row.form.mfr_part_no,
                row.part?.sap_system ?? system,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </span>
        </label>
        {doubts.map((i) => (
          <p key={i.message} className="warn-text">
            {t("table.doubt", { message: i.message })}
          </p>
        ))}
      </th>
      <td className="nowrap">
        {row.ticked ? (
          <span className={`chip ${todo ? "warning" : "ok"}`}>
            {todo ? t("table.todo", { count: todo }) : t("fill.outcome.submit")}
          </span>
        ) : null}
      </td>
      {fields.map((f) => {
        const edit = row.ticked && (all || row.open.has(f));
        const wrong = edit && errorsOf(row.check).some((i) => i.field === f);
        return (
          <td key={f} className={`${WIDE.has(f) ? "fill-wide" : "fill-cell"}${wrong ? " fill-open" : ""}`}>
            {edit ? (
              <Cell row={row} field={f} lists={lists} busy={busy} onChange={onChange} />
            ) : (
              <span className="fill-known">{String(row.form[f] ?? "") || t("common.dash")}</span>
            )}
          </td>
        );
      })}
    </tr>
  );
});

export function FillTable({
  quote,
  sources,
  lists,
  more,
  onSaved,
  onSend,
  onClose,
}: {
  quote: Quote;
  sources: FillSources;
  lists: PartLists;
  /** quotes waiting after this one */
  more: number;
  /** something was saved */
  onSaved: () => void;
  /** the saved parts: the complete ones go into the text file */
  onSend: (parts: Part[]) => Promise<void>;
  onClose: () => void;
}) {
  const { ds, can, access } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const [rows, setRows] = useState<Row[]>(() => firstRows(sources.rows, lists));
  const [system, setSystem] = useState("P50");
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dirty = rows.some((r) => changedFields(r.form, r.saved).length > 0);
  useLeaveGuard(dirty);

  const onChange = useCallback(
    (key: string, change: (f: FormValues) => FormValues) =>
      setRows((rs) => rs.map((r) => (r.src.key === key ? withForm(r, change(r.form), lists) : r))),
    [lists],
  );
  const onTick = useCallback(
    (key: string, on: boolean) =>
      setRows((rs) => rs.map((r) => (r.src.key === key ? { ...r, ticked: on } : r))),
    [],
  );

  const ticked = rows.filter((r) => r.ticked);
  const complete = ticked.filter((r) => !todoOf(r));
  const fields = fillFields(ticked, all);
  const toP50 = ticked.some((r) => (r.part?.sap_system ?? system) === "P50");
  const canSend = can("sap.create");

  /** the first value of the column, for the cells of it that are still empty */
  const firstValue = (f: string) =>
    ticked.find((r) => r.open.has(f) && String(r.form[f] ?? "").trim())?.form[f];
  const isEmpty = (r: Row, f: string) => r.ticked && r.open.has(f) && !String(r.form[f] ?? "").trim();
  const copyDown = (f: string) => {
    const value = firstValue(f);
    if (value === undefined) return;
    setRows((rs) => rs.map((r) => (isEmpty(r, f) ? withForm(r, setField(r.form, f, value), lists) : r)));
  };

  /** the saved parts, or null when something could not be saved (the values stay in the table) */
  async function saveAll(): Promise<Part[] | null> {
    const r = await saveFillRows(
      ds,
      quote.id,
      ticked.map((x) => ({ key: x.src.key, line: x.src.line, part: x.part, form: x.form })),
      { lists, can, user: access.email || "local", sapSystem: system },
    );
    setRows((rs) =>
      rs.map((x) => {
        const part = r.saved.get(x.src.key);
        if (!part) return x;
        const form = toForm(part);
        return withForm({ ...x, part, saved: form }, form, lists);
      }),
    );
    if (r.saved.size) onSaved();
    if (r.failed.length) {
      const nameOf = (key: string) => partLabel(rows.find((x) => x.src.key === key)!.form);
      const list = r.failed.map((f) => `${nameOf(f.key)}: ${f.reason}`).join("; ");
      setError(t("table.failed", { list }));
      return null;
    }
    return [...r.saved.values()];
  }

  const run = (send: boolean) => async () => {
    setBusy(true);
    setError("");
    try {
      const parts = await saveAll();
      if (!parts) return;
      if (send) await onSend(parts);
      else toast("success", t("table.saved", { count: parts.length }));
    } catch (e) {
      setError(e instanceof ValidationError ? e.issues.map((i) => i.message).join(" ") : errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const close = async () => {
    if (dirty && !(await confirm({ message: t("table.leave"), action: t("table.leaveYes"), danger: true })))
      return;
    onClose();
  };

  return (
    <Panel title={t("table.title", { name: quoteTitle(quote) })} icon="grid" className="fill-panel">
      <div className="fill-head">
        <p data-testid="fill-table-summary">
          {rows.length
            ? t("table.summary", { complete: complete.length, total: ticked.length })
            : t("toFill.linesAllDone")}
          {more ? ` ${t("table.more", { count: more })}` : ""}
        </p>
        <div className="fill-actions">
          <button type="button" className="btn" disabled={busy} onClick={() => void close()}>
            {t("common.close")}
          </button>
          {rows.length ? (
            <>
              <button
                type="button"
                className="btn"
                disabled={busy || !ticked.length}
                onClick={() => void run(false)()}
              >
                <Icon name="save" size={14} />
                {t("common.save")}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                data-testid="fill-table-send"
                disabled={busy || !complete.length}
                title={complete.length ? undefined : t("table.sendNone")}
                onClick={() => void run(true)()}
              >
                <Icon name={canSend ? "download" : "check"} size={14} />
                {t(busy ? "common.saving" : canSend ? "table.send" : "table.ready", {
                  count: complete.length,
                })}
              </button>
            </>
          ) : null}
        </div>
      </div>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      {rows.length ? (
        <>
          <div className="fill-options">
            {/* parts from before keep their SAP system */}
            {rows.some((r) => !r.part) ? (
              <label>
                {t("parts.system")}{" "}
                <select
                  className="input"
                  value={system}
                  disabled={busy}
                  onChange={(e) => setSystem(e.target.value)}
                >
                  {SAP_SYSTEMS.map((s) => (
                    <option key={s} value={s}>
                      {t(`option.${s}`)}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="check">
              <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
              {t("table.showAll")}
            </label>
          </div>
          {canSend && toP50 ? <p className="form-warn">{t("toFill.sapP50")}</p> : null}
          <div className="table-wrap fill-wrap">
            <table className="grid ref-grid fill-grid fill-table" data-testid="fill-table">
              <thead>
                <tr>
                  <th scope="col">
                    <label className="fill-name">
                      <input
                        type="checkbox"
                        aria-label={t("toFill.linesAll")}
                        checked={ticked.length === rows.length}
                        disabled={busy}
                        onChange={(e) => {
                          const on = e.target.checked;
                          setRows((rs) => rs.map((r) => ({ ...r, ticked: on })));
                        }}
                      />
                      {t("toFill.colPart")}
                    </label>
                  </th>
                  <th scope="col">{t("toFill.colResult")}</th>
                  {fields.map((f) => {
                    const same =
                      SAME_FOR_ALL.has(f) && firstValue(f) !== undefined && ticked.some((r) => isEmpty(r, f));
                    return (
                      <th key={f} scope="col" title={PART_FIELD_DEFS[f]?.label}>
                        {fieldShort(f)}
                        {same ? (
                          <button
                            type="button"
                            className="link-btn fill-same"
                            title={t("table.sameTitle")}
                            disabled={busy}
                            onClick={() => copyDown(f)}
                          >
                            {t("table.same")}
                          </button>
                        ) : null}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <RowView
                    key={r.src.key}
                    row={r}
                    fieldList={fields.join(" ")}
                    all={all}
                    system={system}
                    lists={lists}
                    busy={busy}
                    onChange={onChange}
                    onTick={onTick}
                  />
                ))}
              </tbody>
            </table>
          </div>
          <PartFieldLists lists={lists} />
        </>
      ) : null}
      {sources.left.length ? (
        <p className="hint" data-testid="fill-table-left">
          {t("table.left", {
            list: sources.left
              .map((l) => `${l.pos || t("common.dash")} (${l.status ? statusLabel(l.status) : l.reason})`)
              .join(", "),
          })}
        </p>
      ) : null}
    </Panel>
  );
}
