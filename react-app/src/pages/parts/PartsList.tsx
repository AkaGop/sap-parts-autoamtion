/** Parts list (M3.1): status tabs with counts, search, filters, sortable columns, column choice, saved views. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "../../app/AppContext";
import {
  applyPartQuery,
  cleanQuery,
  DEFAULT_QUERY,
  PART_COLUMNS,
  parseViews,
  statusCounts,
  upsertView,
  type PartQuery,
  type SavedView,
} from "../../domain/part-list";
import { PART_STATUSES, SAP_SYSTEMS } from "../../domain/schema";
import { t } from "../../i18n/t";
import {
  listDuplicateFlags,
  loadDuplicateSource,
  type DuplicateSource,
} from "../../services/duplicate-service";
import { hrefFor } from "../../shell/routes";
import { Dialog, Field } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { Empty, PageHead, Panel } from "../../ui/kit";
import { LoadFailed, errorText } from "../../ui/useLoad";
import { Tabs, type TabItem } from "../../ui/Tabs";
import { useToast } from "../../ui/Toasts";
import { useVirtualRows } from "../../ui/useVirtualRows";
import { BulkEditDialog } from "./BulkEditDialog";
import { NewPartDialog } from "./NewPartDialog";
import { partCell, STATUS_CHIP, statusLabel } from "./part-format";

type Row = Record<string, unknown> & { id: string };
type Tab = PartQuery["status"];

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
  const [dupSrc, setDupSrc] = useState<DuplicateSource | null>(null);
  const [q, setQ] = useState<PartQuery>(() => cleanQuery(JSON.parse(read(qKey) ?? "null")));
  const [views, setViews] = useState<SavedView[]>(() => parseViews(read(vKey)));
  const [view, setView] = useState("");
  const [creating, setCreating] = useState(false);
  const [naming, setNaming] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [bulk, setBulk] = useState(false);
  const canBulk = can("parts.bulk_edit");
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setError(null);
    const [p, mg, dup] = await Promise.all([
      ds.repo("parts").all(),
      ds.repo("materialGroups").all(),
      loadDuplicateSource(ds),
    ]);
    setParts(p as unknown as Row[]);
    setDupSrc(dup);
    setGroups(mg.map((m) => m.code).sort());
  }, [ds]);
  useEffect(() => {
    reload().catch((e: unknown) => setError(errorText(e)));
  }, [reload]);
  useEffect(() => write(qKey, JSON.stringify(q)), [q, qKey]);

  const set = (patch: Partial<PartQuery>) => {
    setQ((x) => ({ ...x, ...patch }));
    setView("");
  };
  const shown = useMemo(() => (parts ? applyPartQuery(parts, q, me) : []), [parts, q, me]);
  const dupFlags = useMemo(
    () => (dupSrc && parts ? listDuplicateFlags(dupSrc, parts as never) : new Map<string, string[]>()),
    [dupSrc, parts],
  );
  const counts = useMemo(() => statusCounts(parts ?? [], q, me), [parts, q, me]);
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

  const tabs: TabItem<Tab>[] = (["all", ...PART_STATUSES] as Tab[]).map((s) => ({
    key: s,
    label: t("parts.tabCount", { label: s === "all" ? t("parts.all") : statusLabel(s), count: counts[s] }),
  }));
  const cols = q.columns.map((k) => PART_COLUMNS.find((c) => c.key === k)!).filter(Boolean);
  const filtered = q.search || q.sapSystem || q.materialGroup || q.mine;

  const shownIds = shown.map((p) => p.id);
  const allOn = shownIds.length > 0 && shownIds.every((id) => selected.has(id));
  const toggle = (id: string, on: boolean) =>
    setSelected((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });
  const span = cols.length + (canBulk ? 1 : 0);

  function saveViews(next: SavedView[]) {
    setViews(next);
    write(vKey, JSON.stringify(next));
  }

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
      <Tabs label={t("parts.tabs")} active={q.status} onChange={(s) => set({ status: s })} items={tabs} />
      <div className="tab-body" role="tabpanel" aria-labelledby={`tab-${q.status}`}>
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
              <input type="checkbox" checked={q.mine} onChange={(e) => set({ mine: e.target.checked })} />
              {t("parts.mine")}
            </label>
            {filtered ? (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => set({ search: "", sapSystem: "", materialGroup: "", mine: false })}
              >
                {t("parts.clear")}
              </button>
            ) : null}
            <span className="spacer" />
            <details className="col-chooser">
              <summary className="btn btn-sm">
                <Icon name="sliders" size={14} />
                {t("parts.columns", { count: cols.length })}
              </summary>
              <fieldset className="col-list plain-fieldset">
                <legend className="sr-only">{t("parts.columnsLegend")}</legend>
                {PART_COLUMNS.map((c) => (
                  <label key={c.key} className="check">
                    <input
                      type="checkbox"
                      checked={q.columns.includes(c.key)}
                      disabled={c.key === "id"}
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
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => set({ columns: DEFAULT_QUERY.columns })}
                >
                  {t("parts.defaultColumns")}
                </button>
              </fieldset>
            </details>
            <select
              className="input"
              aria-label={t("parts.views")}
              value={view}
              onChange={(e) => {
                const v = views.find((x) => x.name === e.target.value);
                if (v) {
                  setQ(v.query);
                  setView(v.name);
                } else setView("");
              }}
            >
              <option value="">{t("parts.viewsPick")}</option>
              {views.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name}
                </option>
              ))}
            </select>
            <button type="button" className="btn btn-sm" onClick={() => setNaming(true)}>
              <Icon name="save" size={14} />
              {t("parts.saveView")}
            </button>
            {view ? (
              <button
                type="button"
                className="btn-icon"
                aria-label={t("parts.deleteView", { name: view })}
                title={t("parts.deleteView", { name: view })}
                onClick={() => {
                  saveViews(views.filter((v) => v.name !== view));
                  setView("");
                }}
              >
                <Icon name="trash" size={14} />
              </button>
            ) : null}
          </div>
          <div className="parts-count-row">
            <p className="hint" data-testid="parts-count">
              {t("parts.count", { count: shown.length, total: parts.length })}
            </p>
            {canBulk && selected.size ? (
              <>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => setBulk(true)}>
                  <Icon name="edit" size={14} />
                  {t("bulk.edit", { count: selected.size })}
                </button>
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
                          aria-sort={on ? (q.sort.dir === "asc" ? "ascending" : "descending") : "none"}
                        >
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
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {win.top ? (
                    <tr aria-hidden="true" className="spacer-row" style={{ height: win.top }}>
                      <td colSpan={span} />
                    </tr>
                  ) : null}
                  {shown.slice(win.first, win.last).map((p, i) => (
                    <tr key={p.id} data-row={p.id} aria-rowindex={win.first + i + 2}>
                      {canBulk ? (
                        <td className="sel-col">
                          <input
                            type="checkbox"
                            aria-label={t("bulk.select", { id: p.id })}
                            checked={selected.has(p.id)}
                            onChange={(e) => toggle(p.id, e.target.checked)}
                          />
                        </td>
                      ) : null}
                      {cols.map((c) =>
                        c.key === "id" ? (
                          <td key={c.key} className="mono">
                            <a href={hrefFor("parts", p.id)}>{p.id}</a>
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
                        ) : (
                          <td key={c.key} className={c.type === "number" ? "num mono" : undefined}>
                            {partCell(c.key, c.type, p[c.key])}
                          </td>
                        ),
                      )}
                    </tr>
                  ))}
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
      </div>
      {creating ? (
        <NewPartDialog
          onClose={() => setCreating(false)}
          onCreated={(id) => {
            toast("success", t("parts.created", { id }));
            window.location.hash = hrefFor("parts", id);
          }}
        />
      ) : null}
      {bulk ? (
        <BulkEditDialog
          ids={[...selected]}
          onClose={() => setBulk(false)}
          onDone={(r) => {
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
                t("bulk.skipped", { list: r.skipped.map((x) => `${x.id} (${x.reason})`).join(", ") }),
              );
            setSelected(new Set());
            void reload();
          }}
        />
      ) : null}
      {naming ? (
        <ViewNameDialog
          initial={view}
          onClose={() => setNaming(false)}
          onSave={(name) => {
            const next = upsertView(views, name, q);
            if (typeof next === "string") return next;
            saveViews(next);
            setView(name.trim());
            toast("success", t("parts.viewSaved", { name: name.trim() }));
          }}
        />
      ) : null}
    </>
  );
}

function ViewNameDialog({
  initial,
  onClose,
  onSave,
}: {
  initial: string;
  onClose: () => void;
  onSave: (name: string) => string | void;
}) {
  const [name, setName] = useState(initial);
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
