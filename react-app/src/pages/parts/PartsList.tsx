/**
 * Parts list (M3.1, M7.6 - decision 74): tabs To fill · [Ready for check] · With SAP · Created · All, a calm
 * toolbar (search, All parts | My parts, Filters, Columns with saved views), a Next step column, a preview
 * panel next to the list (click a row) and Submit selected. Users never see the internal id.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "../../app/AppContext";
import {
  applyPartQuery,
  cleanQuery,
  DEFAULT_QUERY,
  PART_COLUMNS,
  parseViews,
  statusCounts,
  tabsFor,
  UNSORTABLE,
  upsertView,
  type PartQuery,
  type PartTab,
  type SavedView,
} from "../../domain/part-list";
import { nextStep, partProgress, type NextStep } from "../../domain/part-progress";
import { SAP_SYSTEMS } from "../../domain/schema";
import type { RecordOf } from "../../domain/types";
import { EDITABLE_STATUSES } from "../../domain/workflow";
import { t } from "../../i18n/t";
import { listDuplicateFlags } from "../../services/duplicate-service";
import { loadPartRules, type PartLists } from "../../services/part-rules";
import { getSetting } from "../../services/settings-service";
import { submitMany, type SubmitManyResult } from "../../services/workflow-service";
import { hrefFor } from "../../shell/routes";
import { Dialog, Field } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { Empty, PageHead, Panel } from "../../ui/kit";
import { LoadFailed, errorText } from "../../ui/useLoad";
import { SegFilter } from "../../ui/SegFilter";
import { Tabs, type TabItem } from "../../ui/Tabs";
import { useToast } from "../../ui/Toasts";
import { useVirtualRows } from "../../ui/useVirtualRows";
import { BulkEditDialog } from "./BulkEditDialog";
import { NewPartDialog } from "./NewPartDialog";
import { PartPreview } from "./PartPreview";
import {
  nextStepText,
  openAtField,
  partCell,
  partLabel,
  STATUS_CHIP,
  statusLabel,
  writeNav,
} from "./part-format";

type Row = Record<string, unknown> & { id: string };
type Part = RecordOf<"parts">;

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // not remembered in private mode
  }
};

export function PartsList() {
  const { ds, access, can } = useApp();
  const toast = useToast();
  const me = access.email;
  const qKey = `sap.parts.query.${me.toLowerCase()}`;
  const vKey = `sap.parts.views.${me.toLowerCase()}`;
  const [parts, setParts] = useState<Row[] | null>(null);
  const [groups, setGroups] = useState<string[]>([]);
  const [lists, setLists] = useState<PartLists | null>(null);
  const [approval, setApproval] = useState(false);
  const [q, setQ] = useState<PartQuery>(() => cleanQuery(JSON.parse(read(qKey) ?? "null")));
  const [views, setViews] = useState<SavedView[]>(() => parseViews(read(vKey)));
  const [creating, setCreating] = useState(false);
  const [naming, setNaming] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [bulk, setBulk] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [submitResult, setSubmitResult] = useState<SubmitManyResult | null>(null);
  const [busy, setBusy] = useState(false);
  const canBulk = can("parts.bulk_edit") || can("parts.submit");
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setError(null);
    const [p, mg, l, a] = await Promise.all([
      ds.repo("parts").all(),
      ds.repo("materialGroups").all(),
      loadPartRules(ds),
      getSetting<boolean>(ds, "workflow.approval"),
    ]);
    setParts(p as unknown as Row[]);
    setLists(l);
    setApproval(a === true);
    setGroups(mg.map((m) => m.code).sort());
  }, [ds]);
  useEffect(() => {
    reload().catch((e: unknown) => setError(errorText(e)));
  }, [reload]);
  useEffect(() => write(qKey, JSON.stringify(q)), [q, qKey]);

  const set = (patch: Partial<PartQuery>) => setQ((x) => ({ ...x, ...patch }));
  const shown = useMemo(() => (parts ? applyPartQuery(parts, q, me) : []), [parts, q, me]);
  // the order of the list, for ← / → and Save and next in the form
  useEffect(() => writeNav(shown.map((p) => ({ id: p.id, s: String(p.status) }))), [shown]);
  const dupFlags = useMemo(() => {
    if (!lists || !parts) return new Map<string, string[]>();
    // other app parts are named by their text, SAP numbers stay numbers (decision 74)
    const names = new Map(parts.map((p) => [p.id, partLabel(p)]));
    const raw = listDuplicateFlags(lists.duplicates, parts as never);
    return new Map([...raw].map(([id, list]) => [id, list.map((x) => names.get(x) ?? x)]));
  }, [lists, parts]);
  const counts = useMemo(() => statusCounts(parts ?? [], q, me), [parts, q, me]);
  // Ready for check shows while the approval step is on or any part waits there (not only the filtered ones),
  // so a search does not make the open tab disappear
  const waiting = useMemo(() => (parts ?? []).filter((p) => p.status === "ready_for_check").length, [parts]);
  const tabKeys = tabsFor(approval, waiting);
  const tabMissing = !!parts && !tabKeys.includes(q.status);
  useEffect(() => {
    // a stored query or view on a tab that is not shown: go to To fill, so the tab and the rows agree
    if (tabMissing) setQ((x) => ({ ...x, status: "to_fill" }));
  }, [tabMissing]);
  const { win, bind } = useVirtualRows(true, shown.length, [q.search, q.sort, q.status]);

  if (!parts)
    return (
      <>
        <PageHead title={t("nav.parts")} sub={t("page.parts.sub")} />
        {error ? (
          <LoadFailed
            error={error}
            retry={() => void reload().catch((e: unknown) => setError(errorText(e)))}
          />
        ) : (
          <p className="hint">{t("common.loading")}</p>
        )}
      </>
    );

  const tabs: TabItem<PartTab>[] = tabKeys.map((k) => ({
    key: k,
    label: t("parts.tabCount", { label: t(`parts.tab.${k}`), count: counts[k] }),
  }));
  const tab = tabMissing ? "to_fill" : q.status;
  const cols = q.columns.map((k) => PART_COLUMNS.find((c) => c.key === k)!).filter(Boolean);
  const activeFilters = [q.sapSystem, q.materialGroup, q.showCancelled].filter(Boolean).length;
  const filtered = q.search || activeFilters || q.mine;
  const step = (p: Row): NextStep =>
    nextStep(p, p.status === "to_fill" && lists ? partProgress(p, lists.rules) : null);

  const shownIds = shown.map((p) => p.id);
  const allOn = shownIds.length > 0 && shownIds.every((id) => selected.has(id));
  const toggle = (id: string, on: boolean) =>
    setSelected((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });
  const span = cols.length + (canBulk ? 2 : 1);
  const editableRow = (p: Row) => EDITABLE_STATUSES.has(String(p.status)) && can("parts.edit");
  const edit = (id: string, field?: string | null) => {
    openAtField(field ?? null);
    window.location.hash = hrefFor("parts", id);
  };
  // only a part of the list shown: after a tab or filter change the preview closes by itself
  const previewPart = preview
    ? (shown.find((p) => p.id === preview) as unknown as Part | undefined)
    : undefined;
  const selectedToFill = shown.filter((p) => selected.has(p.id) && p.status === "to_fill");

  function saveViews(next: SavedView[]) {
    setViews(next);
    write(vKey, JSON.stringify(next));
  }

  async function submitSelected() {
    if (!lists) return;
    setBusy(true);
    try {
      const r = await submitMany(ds, selectedToFill as unknown as Part[], {
        can,
        user: access.email,
        rules: lists.rules,
      });
      setSubmitResult(r);
      setSelected(new Set());
      await reload();
    } catch (e) {
      toast("error", errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const stepCell = (p: Row) => {
    const s = step(p);
    const text = nextStepText(s);
    if (s.key === "missing" || s.key === "fix" || s.key === "submit")
      return editableRow(p) ? (
        <button
          type="button"
          className={`link-btn next-step ${s.key}`}
          onClick={(e) => {
            e.stopPropagation();
            edit(p.id, s.key === "submit" ? null : s.field);
          }}
        >
          {text}
        </button>
      ) : (
        <span className={`next-step ${s.key}`}>{text}</span>
      );
    if (s.key === "export" || s.key === "sapNumber")
      return (
        <a className={`next-step ${s.key}`} href={hrefFor("sap")} onClick={(e) => e.stopPropagation()}>
          {text}
        </a>
      );
    return <span className={`next-step ${s.key}`}>{text}</span>;
  };

  return (
    <>
      <PageHead title={t("nav.parts")} sub={t("page.parts.sub")}>
        {can("parts.create") ? (
          <button type="button" className="btn-primary" onClick={() => setCreating(true)}>
            <Icon name="plus" size={15} />
            {t("parts.new")}
          </button>
        ) : null}
      </PageHead>
      <Tabs label={t("parts.tabs")} active={tab} onChange={(s) => set({ status: s })} items={tabs} />
      <div className="tab-body" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        <div className={previewPart ? "parts-split" : undefined}>
          <Panel>
            <div className="parts-tools">
              <input
                type="search"
                className="profile-search"
                aria-label={t("parts.search")}
                placeholder={t("parts.search")}
                value={q.search}
                onChange={(e) => set({ search: e.target.value })}
              />
              <SegFilter
                name="parts-scope"
                label={t("parts.scope")}
                value={q.mine ? "mine" : "all"}
                onChange={(v) => set({ mine: v === "mine" })}
                options={[
                  { value: "all", label: t("parts.allParts") },
                  { value: "mine", label: t("parts.myParts") },
                ]}
              />
              <details className="col-chooser">
                <summary className={`btn btn-sm${activeFilters ? " active" : ""}`}>
                  <Icon name="sliders" size={14} />
                  {activeFilters ? t("parts.filtersCount", { count: activeFilters }) : t("parts.filters")}
                </summary>
                <div className="col-list filter-pop">
                  <select
                    className="input"
                    aria-label={t("parts.filterSystem")}
                    value={q.sapSystem}
                    onChange={(e) => set({ sapSystem: e.target.value })}
                  >
                    <option value="">{t("parts.allSystems")}</option>
                    {SAP_SYSTEMS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <select
                    className="input"
                    aria-label={t("parts.filterGroup")}
                    value={q.materialGroup}
                    onChange={(e) => set({ materialGroup: e.target.value })}
                  >
                    <option value="">{t("parts.allGroups")}</option>
                    {groups.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={q.showCancelled}
                      onChange={(e) => set({ showCancelled: e.target.checked })}
                    />
                    {t("parts.showCancelled")}
                  </label>
                </div>
              </details>
              {filtered ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    set({ search: "", sapSystem: "", materialGroup: "", mine: false, showCancelled: false })
                  }
                >
                  {t("parts.clear")}
                </button>
              ) : null}
              <span className="spacer" />
              <details className="col-chooser">
                <summary className="btn btn-sm">
                  <Icon name="grid" size={14} />
                  {t("parts.columns", { count: cols.length })}
                </summary>
                <div className="col-list">
                  <fieldset className="plain-fieldset">
                    <legend className="sr-only">{t("parts.columnsLegend")}</legend>
                    {PART_COLUMNS.map((c) => (
                      <label key={c.key} className="check">
                        <input
                          type="checkbox"
                          checked={q.columns.includes(c.key)}
                          disabled={c.key === "desc_en"}
                          onChange={(e) =>
                            set({
                              columns: e.target.checked
                                ? PART_COLUMNS.map((x) => x.key).filter(
                                    (k) => k === c.key || q.columns.includes(k),
                                  )
                                : q.columns.filter((k) => k !== c.key),
                            })
                          }
                        />
                        {c.label}
                      </label>
                    ))}
                  </fieldset>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => set({ columns: DEFAULT_QUERY.columns })}
                  >
                    {t("parts.defaultColumns")}
                  </button>
                  <div className="views-box">
                    <strong>{t("parts.viewsTitle")}</strong>
                    {views.length ? (
                      <ul className="views-list">
                        {views.map((v) => (
                          <li key={v.name}>
                            <button type="button" className="link-btn" onClick={() => setQ(v.query)}>
                              {v.name}
                            </button>
                            <button
                              type="button"
                              className="btn-icon"
                              aria-label={t("parts.deleteView", { name: v.name })}
                              title={t("parts.deleteView", { name: v.name })}
                              onClick={() => saveViews(views.filter((x) => x.name !== v.name))}
                            >
                              <Icon name="trash" size={13} />
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="hint">{t("parts.noViews")}</p>
                    )}
                    <button type="button" className="btn btn-sm" onClick={() => setNaming(true)}>
                      <Icon name="save" size={14} />
                      {t("parts.saveThisView")}
                    </button>
                  </div>
                </div>
              </details>
            </div>
            <div className="parts-count-row">
              <p className="hint" data-testid="parts-count">
                {t("parts.count", { count: shown.length, total: parts.length })}
              </p>
              {canBulk && selected.size ? (
                <>
                  {can("parts.submit") && selectedToFill.length ? (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={busy || !lists}
                      onClick={() => void submitSelected()}
                    >
                      <Icon name="check" size={14} />
                      {t("bulk.submit", { count: selectedToFill.length })}
                    </button>
                  ) : null}
                  {can("parts.bulk_edit") ? (
                    <button type="button" className="btn btn-sm" onClick={() => setBulk(true)}>
                      <Icon name="edit" size={14} />
                      {t("bulk.edit", { count: selected.size })}
                    </button>
                  ) : null}
                  <button type="button" className="btn btn-sm" onClick={() => setSelected(new Set())}>
                    {t("bulk.clearSel")}
                  </button>
                </>
              ) : null}
            </div>
            {shown.length === 0 ? (
              <Empty
                icon="search"
                title={parts.length ? t("parts.noMatch") : t("parts.empty")}
                text={parts.length ? undefined : t("parts.emptyText")}
              />
            ) : (
              <div {...bind} className="table-wrap tall">
                <table className="grid ref-grid virtual parts-grid" aria-rowcount={shown.length + 1}>
                  <thead>
                    <tr>
                      {canBulk ? (
                        <th scope="col" className="sel-col">
                          <input
                            type="checkbox"
                            aria-label={t("bulk.selectAll")}
                            checked={allOn}
                            onChange={(e) =>
                              setSelected(e.target.checked ? new Set([...selected, ...shownIds]) : new Set())
                            }
                          />
                        </th>
                      ) : null}
                      {cols.map((c) => {
                        const on = q.sort.field === c.key;
                        return (
                          <th
                            key={c.key}
                            scope="col"
                            className={c.type === "number" ? "num" : undefined}
                            aria-sort={
                              UNSORTABLE.has(c.key)
                                ? undefined
                                : on
                                  ? q.sort.dir === "asc"
                                    ? "ascending"
                                    : "descending"
                                  : "none"
                            }
                          >
                            {UNSORTABLE.has(c.key) ? (
                              c.label
                            ) : (
                              <button
                                type="button"
                                className="th-sort"
                                onClick={() =>
                                  set({
                                    sort: { field: c.key, dir: on && q.sort.dir === "asc" ? "desc" : "asc" },
                                  })
                                }
                              >
                                {c.label}
                                {on ? (
                                  <Icon
                                    name={q.sort.dir === "asc" ? "chevron_down" : "chevron_right"}
                                    size={12}
                                  />
                                ) : null}
                              </button>
                            )}
                          </th>
                        );
                      })}
                      <th scope="col" className="act-col">
                        <span className="sr-only">{t("parts.edit")}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {win.top ? (
                      <tr aria-hidden="true" className="spacer-row" style={{ height: win.top }}>
                        <td colSpan={span} />
                      </tr>
                    ) : null}
                    {shown.slice(win.first, win.last).map((p, i) => {
                      const name = partLabel(p);
                      return (
                        <tr
                          key={p.id}
                          data-row={p.id}
                          aria-rowindex={win.first + i + 2}
                          aria-selected={preview === p.id}
                          className={`click-row${preview === p.id ? " selected" : ""}`}
                          onClick={() => setPreview(p.id)}
                        >
                          {canBulk ? (
                            <td className="sel-col" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                aria-label={t("bulk.select", { name })}
                                checked={selected.has(p.id)}
                                onChange={(e) => toggle(p.id, e.target.checked)}
                              />
                            </td>
                          ) : null}
                          {cols.map((c) =>
                            c.key === "desc_en" ? (
                              <td key={c.key} className="part-name">
                                <button
                                  type="button"
                                  className="link-btn"
                                  aria-label={t("parts.openPreview", { name })}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setPreview(p.id);
                                  }}
                                >
                                  {name}
                                </button>
                                {dupFlags.has(p.id) ? (
                                  <span
                                    className="dup-flag"
                                    role="img"
                                    aria-label={t("dup.flag", { list: dupFlags.get(p.id)!.join(", ") })}
                                    title={t("dup.flag", { list: dupFlags.get(p.id)!.join(", ") })}
                                  >
                                    <Icon name="alert" size={13} />
                                  </span>
                                ) : null}
                              </td>
                            ) : c.key === "status" ? (
                              <td key={c.key}>
                                <span
                                  className={`chip ${STATUS_CHIP[p.status as keyof typeof STATUS_CHIP] ?? "neutral"}`}
                                >
                                  {statusLabel(p.status)}
                                </span>
                              </td>
                            ) : c.key === "next_step" ? (
                              <td key={c.key} data-testid="next-step">
                                {stepCell(p)}
                              </td>
                            ) : (
                              <td key={c.key} className={c.type === "number" ? "num mono" : undefined}>
                                {partCell(c.key, c.type, p[c.key])}
                              </td>
                            ),
                          )}
                          <td className="act-col">
                            {editableRow(p) ? (
                              <a
                                className="btn-icon"
                                href={hrefFor("parts", p.id)}
                                aria-label={t("parts.editOf", { name })}
                                title={t("parts.editOf", { name })}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openAtField(null);
                                }}
                              >
                                <Icon name="edit" size={14} />
                              </a>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                    {win.bottom ? (
                      <tr aria-hidden="true" className="spacer-row" style={{ height: win.bottom }}>
                        <td colSpan={span} />
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
          {previewPart ? (
            <PartPreview
              part={previewPart}
              rules={lists?.rules ?? null}
              editable={editableRow(previewPart as unknown as Row)}
              onClose={() => {
                const id = preview;
                setPreview(null);
                document.querySelector<HTMLElement>(`tr[data-row="${id}"] .part-name button`)?.focus();
              }}
              onEdit={(field) => edit(previewPart.id, field)}
            />
          ) : null}
        </div>
      </div>
      {creating ? (
        <NewPartDialog
          onClose={() => setCreating(false)}
          onCreated={(id, name) => {
            toast("success", t("parts.created", { name }));
            window.location.hash = hrefFor("parts", id);
          }}
        />
      ) : null}
      {bulk ? (
        <BulkEditDialog
          ids={[...selected]}
          onClose={() => setBulk(false)}
          onDone={(r) => {
            const nameOf = (id: string) => partLabel(parts.find((p) => p.id === id) ?? {});
            toast(
              r.skipped.length ? "warning" : "success",
              t("bulk.done", {
                changed: r.changed.length,
                unchanged: r.unchanged.length,
                skipped: r.skipped.length,
              }),
            );
            if (r.skipped.length)
              toast(
                "info",
                t("bulk.skipped", {
                  list: r.skipped.map((x) => `${nameOf(x.id)} (${x.reason})`).join(", "),
                }),
              );
            setSelected(new Set());
            void reload();
          }}
        />
      ) : null}
      {submitResult ? (
        <Dialog title={t("bulk.submitTitle")} onClose={() => setSubmitResult(null)}>
          <div data-testid="submit-result">
            <p>{t("bulk.submitted", { count: submitResult.submitted.length })}</p>
            {submitResult.submitted.length ? (
              <ul className="issue-list">
                {submitResult.submitted.map((p) => (
                  <li key={p.id}>{partLabel(p)}</li>
                ))}
              </ul>
            ) : null}
            {submitResult.kept.length ? (
              <>
                <p className="warn-text">{t("bulk.kept", { count: submitResult.kept.length })}</p>
                <ul className="issue-list">
                  {submitResult.kept.map((k) => (
                    <li key={k.part.id}>
                      {t("bulk.keptLine", { name: partLabel(k.part), reason: k.reason })}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </div>
        </Dialog>
      ) : null}
      {naming ? (
        <ViewNameDialog
          onClose={() => setNaming(false)}
          onSave={(name) => {
            const next = upsertView(views, name, q);
            if (typeof next === "string") return next;
            saveViews(next);
            toast("success", t("parts.viewSaved", { name: name.trim() }));
          }}
        />
      ) : null}
    </>
  );
}

function ViewNameDialog({
  onClose,
  onSave,
}: {
  onClose: () => void;
  onSave: (name: string) => string | void;
}) {
  const [name, setName] = useState("");
  return (
    <Dialog title={t("parts.saveViewTitle")} onClose={onClose} onSubmit={() => onSave(name)}>
      <Field label={t("parts.viewName")} hint={t("parts.viewHint")} htmlFor="view-name">
        <input
          id="view-name"
          autoFocus
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
    </Dialog>
  );
}
