/** One reference list: search, sortable columns, add / edit / delete (right ref.edit). */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../../app/AppContext";
import { refTable, type RefEntity } from "../../domain/reference-config";
import { SCHEMA, type FieldDef } from "../../domain/schema";
import { t } from "../../i18n/t";
import { ConflictError, ValidationError } from "../../repositories/errors";
import { exportList } from "../../services/export-service";
import { deactivateRef, deleteRef, refUsage, saveRef } from "../../services/reference-service";
import { Dialog } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { Empty, Panel } from "../../ui/kit";
import { downloadBlob } from "../../ui/download";
import { useToast } from "../../ui/Toasts";
import { visibleRange } from "../../ui/virtual";
import { cellText, compareCells, matches, type Row } from "./ref-format";
import { ImportDialog } from "./ImportDialog";
import { RecordDialog } from "./RecordDialog";
import { SupplierTry } from "./SupplierTry";
import { UseForTry } from "./UseForTry";

/** Big lists (suppliers, glossary) draw only the rows in view; starting row height until measured. */
export const ROW_H = 41;
const VIEW_H = 560;

const errText = (e: unknown) =>
  e instanceof ValidationError
    ? e.issues.map((i) => i.message).join(" ")
    : e instanceof Error
      ? e.message
      : String(e);

export function RefTab({ entity }: { entity: RefEntity }) {
  const { ds, can } = useApp();
  const toast = useToast();
  const cfg = refTable(entity)!;
  const def = SCHEMA[entity];
  const fields: Record<string, FieldDef> = def.fields;
  const editable = can("ref.edit");
  const importable = can("ref.import");
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);

  async function doExport() {
    setExporting(true);
    try {
      const out = await exportList(ds, entity);
      downloadBlob(new Blob([out.bytes as BlobPart], { type: out.mime }), out.fileName);
      toast("success", t("ref.exported", { count: out.rows, file: out.fileName }));
    } catch (e) {
      toast("error", errText(e));
    } finally {
      setExporting(false);
    }
  }
  const [rows, setRows] = useState<Row[] | null>(null);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState(cfg.sort);
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [deleting, setDeleting] = useState<{ row: Row; used: number } | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  const [rowH, setRowH] = useState(ROW_H);
  // The real row height (fonts, theme, zoom) - measured, so the scroll position maps to the right rows.
  useLayoutEffect(() => {
    const h = wrap.current?.querySelector<HTMLElement>("tbody tr[data-row]")?.offsetHeight;
    if (h && Math.abs(h - rowH) > 0.5) setRowH(h);
  }, [rows, rowH]);

  const reload = useCallback(async () => {
    setRows((await ds.repo(entity).all()) as unknown as Row[]);
  }, [ds, entity]);
  useEffect(() => {
    void reload();
  }, [reload]);

  const shown = useMemo(() => {
    const list = (rows ?? []).filter((r) => matches(r, cfg.search, search));
    list.sort((a, b) => {
      const c = compareCells(a[sort.field], b[sort.field]);
      return sort.dir === "desc" ? -c : c;
    });
    return list;
  }, [rows, search, sort, cfg.search]);

  useEffect(() => {
    wrap.current?.scrollTo?.(0, 0);
    setScrollTop(0);
  }, [search, sort]);

  if (!rows) return <p className="hint">{t("common.loading")}</p>;
  const win = cfg.big
    ? visibleRange(scrollTop, VIEW_H, rowH, shown.length)
    : { first: 0, last: shown.length, top: 0, bottom: 0 };
  const colCount = cfg.columns.length + (editable ? 1 : 0);
  const title = (r: Row) => cellText(undefined, r[def.title]);

  return (
    <>
      {entity === "toolLines" ? <UseForTry rows={rows} /> : null}
      {entity === "suppliers" ? <SupplierTry rows={rows} /> : null}
      <Panel
        title={def.label}
        icon={cfg.icon}
        actions={
          <>
            <button type="button" className="btn btn-sm" disabled={exporting} onClick={() => void doExport()}>
              <Icon name="download" size={14} />
              {t("ref.export")}
            </button>
            {importable ? (
              <button type="button" className="btn btn-sm" onClick={() => setImporting(true)}>
                <Icon name="folder" size={14} />
                {t("ref.import")}
              </button>
            ) : null}
            {editable ? (
              <button type="button" className="btn-primary btn-sm" onClick={() => setEditing("new")}>
                <Icon name="plus" size={14} />
                {t("ref.add")}
              </button>
            ) : null}
          </>
        }
      >
        <p className="hint group-sub">{def.description}</p>
        {!editable ? <p className="notice">{t("ref.readOnly")}</p> : null}
        <div className="list-tools">
          <input
            type="search"
            className="profile-search"
            aria-label={t("ref.search", { list: def.label })}
            placeholder={t("ref.search", { list: def.label })}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <span className="hint" data-testid="ref-count">
            {t("ref.count", { count: shown.length, total: rows.length })}
          </span>
        </div>
        {shown.length === 0 ? (
          <Empty icon="search" title={rows.length ? t("ref.noMatch") : t("ref.empty")} />
        ) : (
          <div
            ref={wrap}
            className="table-wrap tall"
            onScroll={cfg.big ? (e) => setScrollTop(e.currentTarget.scrollTop) : undefined}
          >
            <table
              className={`grid ref-grid${cfg.big ? " virtual" : ""}`}
              data-entity={entity}
              aria-rowcount={shown.length + 1}
            >
              <thead>
                <tr>
                  {cfg.columns.map((c) => {
                    const on = sort.field === c;
                    return (
                      <th
                        key={c}
                        scope="col"
                        className={fields[c]?.type === "number" ? "num" : undefined}
                        aria-sort={on ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
                      >
                        <button
                          type="button"
                          className="th-sort"
                          onClick={() =>
                            setSort({ field: c, dir: on && sort.dir === "asc" ? "desc" : "asc" })
                          }
                        >
                          {fields[c]?.label ?? c}
                          {on ? (
                            <Icon name={sort.dir === "asc" ? "chevron_down" : "chevron_right"} size={12} />
                          ) : null}
                        </button>
                      </th>
                    );
                  })}
                  {editable ? (
                    <th scope="col">
                      <span className="sr-only">{t("ref.actions")}</span>
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {win.top ? (
                  <tr aria-hidden="true" className="spacer-row" style={{ height: win.top }}>
                    <td colSpan={colCount} />
                  </tr>
                ) : null}
                {shown.slice(win.first, win.last).map((r, i) => (
                  <tr key={r.id} data-row={title(r)} aria-rowindex={win.first + i + 2}>
                    {cfg.columns.map((c) => (
                      <Cell key={c} def={fields[c]} value={r[c]} />
                    ))}
                    {editable ? (
                      <td className="row-actions">
                        <button type="button" className="btn btn-sm" onClick={() => setEditing(r)}>
                          {t("common.edit")}
                          <span className="sr-only">{title(r)}</span>
                        </button>
                        <button
                          type="button"
                          className="btn-icon"
                          title={t("ref.deleteRow", { name: title(r) })}
                          aria-label={t("ref.deleteRow", { name: title(r) })}
                          onClick={() =>
                            void refUsage(ds, entity, r).then((used) => setDeleting({ row: r, used }))
                          }
                        >
                          <Icon name="trash" size={14} />
                        </button>
                      </td>
                    ) : null}
                  </tr>
                ))}
                {win.bottom ? (
                  <tr aria-hidden="true" className="spacer-row" style={{ height: win.bottom }}>
                    <td colSpan={colCount} />
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {editing ? (
        <RecordDialog
          entity={entity}
          row={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSave={async (data) => {
            const existing = editing === "new" ? undefined : editing;
            try {
              const saved = (await saveRef(ds, entity, data, existing as never)) as unknown as Row;
              toast("success", t(existing ? "ref.saved" : "ref.added", { name: title(saved) }));
              await reload();
            } catch (e) {
              if (e instanceof ConflictError) {
                await reload();
                return t("common.conflict");
              }
              if (e instanceof ValidationError) return errText(e);
              throw e;
            }
          }}
        />
      ) : null}
      {importing ? (
        <ImportDialog
          entity={entity}
          onClose={() => setImporting(false)}
          onDone={async (summary) => {
            toast("success", summary);
            await reload();
          }}
        />
      ) : null}
      {deleting && deleting.used ? (
        <Dialog
          title={t("ref.deactivateTitle", { name: title(deleting.row) })}
          submitLabel={t("ref.deactivate")}
          onClose={() => setDeleting(null)}
          onSubmit={
            deleting.row.active === false
              ? undefined
              : async () => {
                  try {
                    await deactivateRef(ds, entity, deleting.row as never);
                  } catch (e) {
                    if (e instanceof ConflictError) {
                      await reload();
                      return t("common.conflict");
                    }
                    return errText(e);
                  }
                  toast("success", t("ref.deactivated", { name: title(deleting.row) }));
                  await reload();
                }
          }
        >
          <p>{t("ref.inUse", { name: title(deleting.row), count: deleting.used })}</p>
          {deleting.row.active === false ? <p className="notice">{t("ref.alreadyInactive")}</p> : null}
        </Dialog>
      ) : deleting ? (
        <Dialog
          title={t("ref.deleteTitle", { name: title(deleting.row) })}
          danger
          submitLabel={t("common.delete")}
          onClose={() => setDeleting(null)}
          onSubmit={async () => {
            try {
              await deleteRef(ds, entity, deleting.row as never);
            } catch (e) {
              if (e instanceof ConflictError) {
                await reload();
                return t("common.conflict");
              }
              return errText(e);
            }
            toast("success", t("ref.deleted", { name: title(deleting.row) }));
            await reload();
          }}
        >
          <p>{t("ref.deleteText", { name: title(deleting.row), list: def.label })}</p>
        </Dialog>
      ) : null}
    </>
  );
}

function Cell({ def, value }: { def?: FieldDef; value: unknown }) {
  if (def?.type === "bool")
    return (
      <td>
        <span className={`chip ${value !== false ? "ok" : "neutral"}`}>
          {value !== false ? t("common.active") : t("common.inactive")}
        </span>
      </td>
    );
  if (def?.type === "list" && Array.isArray(value))
    return (
      <td>
        <span className="chip-row">
          {value.map((v) => (
            <span key={String(v)} className="chip info token-chip">
              {String(v)}
            </span>
          ))}
        </span>
      </td>
    );
  const text = cellText(def, value);
  return (
    <td className={def?.type === "number" ? "num mono" : undefined}>
      {text || <span className="hint">{t("common.dash")}</span>}
    </td>
  );
}
