/**
 * The fill table (M9.14, decision 102): the parts of a quote one at a time, with only the fields that are still to
 * fill in two rows: up to the class, and everything else (M9.16). Nothing is saved before Save or Save and get text file;
 * after that the parts wait in To fill or are ready for SAP.
 */
import { memo, useCallback, useState } from "react";
import { useApp } from "../../app/AppContext";
import { checkForm, fillFields, openFields, SAME_FOR_ALL } from "../../domain/fill-table";
import type { PartCheck } from "../../domain/part-checks";
import { changedFields, PART_FIELD_DEFS, setField, toForm, type FormValues } from "../../domain/part-form";
import { SAP_SYSTEMS } from "../../domain/schema";
import { FIELD_COLUMNS } from "../../domain/to-fill";
import type { RecordOf } from "../../domain/types";
import { t } from "../../i18n/t";
import { saveFillRows, type FillSource, type FillSources } from "../../services/fill-service";
import type { PartLists } from "../../services/part-rules";
import { issuesOf, type Quote } from "../../services/quote-service";
import { fieldShort } from "../../services/to-fill-service";
import { useConfirm } from "../../ui/Confirm";
import { Icon } from "../../ui/Icon";
import { Panel } from "../../ui/kit";
import { useToast } from "../../ui/Toasts";
import { useLeaveGuard } from "../../ui/useLeaveGuard";
import { problemText } from "../../ui/useLoad";
import { quoteTitle } from "../quotes/quote-format";
import { partLabel, statusLabel } from "./part-format";
import { PartFieldHelp, PartFieldInput, PartFieldLists } from "./PartFieldInput";

type Part = RecordOf<"parts">;
const WIDE = new Set(["desc_en", "desc_de", "class_name"]);
const ORDER = FIELD_COLUMNS.map((c) => c.field!);
const UP_TO_CLASS = new Set(ORDER.slice(0, ORDER.indexOf("class_name") + 1));
/** Still to do, not wrong: the field is only marked, no message. */
const TO_DO = new Set(["required", "use_for_empty", "de_suggested", "en_suggested"]);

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

/** First row: what the part is, up to its class. Second row: everything else. */
function fieldRows(fields: string[]): string[][] {
  const last = fields.map((f) => UP_TO_CLASS.has(f)).lastIndexOf(true);
  return [fields.slice(0, last + 1), fields.slice(last + 1)].filter((r) => r.length);
}

const cellId = (row: Row, field: string) => `ft-${row.src.key}-${field}`;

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
  const id = cellId(row, field);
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
  const messages = issues.filter((i) => !TO_DO.has(i.code));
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

const isEmpty = (r: Row, f: string) => r.ticked && r.open.has(f) && !String(r.form[f] ?? "").trim();

const PartCard = memo(function PartCard({
  row,
  emptyList,
  all,
  system,
  lists,
  busy,
  onChange,
  onTick,
  onSame,
}: {
  row: Row;
  /** the fields another part still needs, as one text, so an unchanged card is not drawn again */
  emptyList: string;
  all: boolean;
  system: string;
  lists: PartLists;
  busy: boolean;
  onChange: (key: string, change: (f: FormValues) => FormValues) => void;
  onTick: (key: string, on: boolean) => void;
  onSame: (field: string, value: string) => void;
}) {
  const name = partLabel(row.form);
  const todo = todoOf(row);
  const line = row.src.line;
  const doubts = line ? issuesOf(line.issues) : [];
  const about = [
    line?.pos ? t("table.pos", { pos: line.pos }) : "",
    row.form.mfr_part_no,
    row.part?.sap_system ?? system,
  ];
  return (
    <article className={`fill-card${row.ticked ? "" : " fill-off"}`} aria-label={name}>
      <header className="fill-card-head">
        <label>
          <input
            type="checkbox"
            aria-label={t("table.tick", { name })}
            checked={row.ticked}
            disabled={busy}
            onChange={(e) => onTick(row.src.key, e.target.checked)}
          />
          <strong>{name}</strong>
        </label>
        <span className="hint">{about.filter(Boolean).join(" · ")}</span>
        {row.ticked ? (
          <span className={`chip ${todo ? "warning" : "ok"}`}>
            {todo ? t("table.todo", { count: todo }) : t("fill.outcome.submit")}
          </span>
        ) : null}
      </header>
      {doubts.map((i) => (
        <p key={i.message} className="warn-text">
          {t("table.doubt", { message: i.message })}
        </p>
      ))}
      {row.ticked ? (
        <>
          {fieldRows(fillFields([row], all)).map((fields) => (
            <div key={fields[0]} className="fill-fields">
              {fields.map((f) => {
                const codes = errorsOf(row.check).flatMap((i) => (i.field === f ? [i.code] : []));
                const state = !codes.length ? "" : codes.some((c) => !TO_DO.has(c)) ? " invalid" : " missing";
                const value = String(row.form[f] ?? "").trim();
                const same =
                  SAME_FOR_ALL.has(f) && value && !codes.length && emptyList.split(" ").includes(f);
                return (
                  <div
                    key={f}
                    className={`pf-field${WIDE.has(f) ? " fill-wide" : ""}${state}`}
                    data-field={f}
                  >
                    <div className="fill-label">
                      <label htmlFor={cellId(row, f)} title={PART_FIELD_DEFS[f]?.label}>
                        {fieldShort(f)}
                      </label>
                      {same ? (
                        <button
                          type="button"
                          className="link-btn"
                          title={t("table.sameTitle")}
                          disabled={busy}
                          onClick={() => onSame(f, value)}
                        >
                          {t("table.same")}
                        </button>
                      ) : null}
                    </div>
                    <Cell row={row} field={f} lists={lists} busy={busy} onChange={onChange} />
                  </div>
                );
              })}
            </div>
          ))}
        </>
      ) : null}
    </article>
  );
});

export function FillTable({
  quote,
  sources,
  lists,
  more,
  onSaved,
  onSend,
  robotOn = false,
  onClose,
}: {
  quote: Quote;
  sources: FillSources;
  lists: PartLists;
  /** quotes waiting after this one */
  more: number;
  /** something was saved */
  onSaved: () => void;
  /** the saved parts: the complete ones go into the text file; `robot`: it goes to the SAP robot, not to the PC */
  onSend: (parts: Part[], robot: boolean) => Promise<void>;
  /** setting workflow.robot */
  robotOn?: boolean;
  onClose: () => void;
}) {
  const { ds, can, access } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const [rows, setRows] = useState<Row[]>(() => firstRows(sources.rows, lists));
  const [system, setSystem] = useState("P50");
  const [all, setAll] = useState(false);
  /** the part on the screen: one at a time (decision 105) */
  const [at, setAt] = useState(0);
  const shown = rows[at];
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
  const toP50 = ticked.some((r) => (r.part?.sap_system ?? system) === "P50");
  const canSend = can("sap.create");

  const emptyList = [...SAME_FOR_ALL].filter((f) => rows.some((r) => isEmpty(r, f))).join(" ");
  const onSame = useCallback(
    (f: string, value: string) =>
      setRows((rs) => rs.map((r) => (isEmpty(r, f) ? withForm(r, setField(r.form, f, value), lists) : r))),
    [lists],
  );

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

  const run =
    (send: boolean, robot = false) =>
    async () => {
      if (
        robot &&
        toP50 &&
        !(await confirm({ message: t("monitor.robotP50"), action: t("monitor.robotStart") }))
      )
        return;
      setBusy(true);
      setError("");
      try {
        const parts = await saveAll();
        if (!parts) return;
        if (send) await onSend(parts, robot);
        else toast("success", t("table.saved", { count: parts.length }));
      } catch (e) {
        setError(problemText(e));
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
              {canSend && robotOn ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  data-testid="fill-table-robot"
                  disabled={busy || !complete.length}
                  title={complete.length ? t("monitor.robotStartHint") : t("table.sendNone")}
                  onClick={() => void run(true, true)()}
                >
                  <Icon name="activity" size={14} />
                  {t("table.sendRobot", { count: complete.length })}
                </button>
              ) : null}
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
            <label className="check">
              <input
                type="checkbox"
                checked={ticked.length === rows.length}
                disabled={busy}
                onChange={(e) => {
                  const on = e.target.checked;
                  setRows((rs) => rs.map((r) => ({ ...r, ticked: on })));
                }}
              />
              {t("table.all")}
            </label>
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
          <div className="fill-cards" data-testid="fill-table">
            {shown ? (
              <PartCard
                key={shown.src.key}
                row={shown}
                emptyList={emptyList}
                all={all}
                system={system}
                lists={lists}
                busy={busy}
                onChange={onChange}
                onTick={onTick}
                onSame={onSame}
              />
            ) : null}
          </div>
          {rows.length > 1 ? (
            <div className="fill-steps" role="group" aria-label={t("table.steps")}>
              <button type="button" className="btn" disabled={at === 0} onClick={() => setAt(at - 1)}>
                {t("table.back")}
              </button>
              <div className="fill-numbers">
                {rows.map((r, i) => {
                  const state = !r.ticked ? "off" : todoOf(r) ? "open" : "done";
                  const label = t("table.goTo", {
                    n: i + 1,
                    name: partLabel(r.form),
                    state: t(`table.state.${state}`),
                  });
                  return (
                    <button
                      key={r.src.key}
                      type="button"
                      className={`fill-number ${state}`}
                      aria-label={label}
                      title={label}
                      aria-current={i === at ? "step" : undefined}
                      onClick={() => setAt(i)}
                    >
                      {i + 1}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                className="btn btn-primary"
                disabled={at === rows.length - 1}
                onClick={() => setAt(at + 1)}
              >
                {t("table.next")}
              </button>
            </div>
          ) : null}
          <PartFieldLists />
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
