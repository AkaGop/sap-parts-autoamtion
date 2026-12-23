/** One reference list: search, sortable columns, add / edit / delete (right ref.edit). */
import { useCallback, useMemo, useState } from "react";
import { useApp } from "../../app/AppContext";
import { refTable, type RefEntity } from "../../domain/reference-config";
import { SCHEMA, type FieldDef } from "../../domain/schema";
import type { RecordOf } from "../../domain/types";
import { t } from "../../i18n/t";
import { ConflictError, ValidationError } from "../../repositories/errors";
import { exportList } from "../../services/export-service";
import { takeOverMachineNames } from "../../services/masterlist-service";
import { deactivateRef, deleteRef, refUsage, saveRef } from "../../services/reference-service";
import { Dialog } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { Empty, Panel } from "../../ui/kit";
import { downloadBlob } from "../../ui/download";
import { SpacerRow } from "../../ui/SpacerRow";
import { useToast } from "../../ui/Toasts";
import { errorText, LoadFailed, useFirstLoad } from "../../ui/useLoad";
import { START_ROW_H, useVirtualRows } from "../../ui/useVirtualRows";
import { cellText, compareCells, matches, type Row } from "./ref-format";
import { ImportDialog } from "./ImportDialog";
import { RecordDialog } from "./RecordDialog";
import { SupplierTry } from "./SupplierTry";
import { UseForTry } from "./UseForTry";

/** Big lists (suppliers, glossary) draw only the rows in view; starting row height until measured. */
export const ROW_H = START_ROW_H;

export function RefTab({ entity }: { entity: RefEntity }) {
  const { ds, can } = useApp();
  const toast = useToast();
  const cfg = refTable(entity)!;
  const def = SCHEMA[entity];
  const fields: Record<string, FieldDef> = def.fields;
  const there = ds.hasList(entity);
  const editable = can("ref.edit") && there;
  const importable = can("ref.import") && there;
  const [importing, setImporting] = useState(false);
  const [busy, setBusy] = useState(false);

  async function doExport() {
    setBusy(true);
    try {
      const out = await exportList(ds, entity);
      downloadBlob(new Blob([out.bytes as BlobPart], { type: out.mime }), out.fileName);
      toast("success", t("ref.exported", { count: out.rows, file: out.fileName }));
    } catch (e) {
      toast("error", errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function takeOver() {
    setBusy(true);
    try {
      const count = await takeOverMachineNames(ds);
      toast("success", t("ref.tookOver", { count }));
      await reload();
    } catch (e) {
      toast("error", errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const [rows, setRows] = useState<Row[] | null>(null);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState(cfg.sort);
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [deleting, setDeleting] = useState<{ row: Row; used: number } | null>(null);

  const reload = useCallback(async () => {
    setRows((await ds.repo(entity).all()) as unknown as Row[]);
  }, [ds, entity]);
  const { loadError, again } = useFirstLoad(reload);

  const shown = useMemo(() => {
    const list = (rows ?? []).filter((r) => matches(r, cfg.search, search));
    list.sort((a, b) => {
      const c = compareCells(a[sort.field], b[sort.field]);
      return sort.dir === "desc" ? -c : c;
    });
    return list;
  }, [rows, search, sort, cfg.search]);

  const { win, bind } = useVirtualRows(!!cfg.big, shown.length, [search, sort]);

  if (loadError) return <LoadFailed error={loadError} retry={again} />;
  if (!rows) return <p className="hint">{t("common.loading")}</p>;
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
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void doExport()}>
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
        {!there ? (
          <p className="notice" data-testid="ref-missing">
            {t("ref.missing", { list: def.list })}
          </p>
        ) : !editable ? (
          <p className="notice">{t("ref.readOnly")}</p>
        ) : null}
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
          <Empty
            icon="search"
            title={rows.length ? t("ref.noMatch") : t("ref.empty")}
            action={
              entity === "machineNames" && editable && !rows.length ? (
                <button type="button" className="btn" disabled={busy} onClick={() => void takeOver()}>
                  {t("ref.takeOver")}
                </button>
              ) : undefined
            }
          />
        ) : (
          <div {...bind} className="table-wrap tall">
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
                <SpacerRow height={win.top} colSpan={colCount} />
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
                          onClick={() => {
                            refUsage(ds, entity, r).then(
                              (used) => setDeleting({ row: r, used }),
                              (e: unknown) => toast("error", errorText(e)),
                            );
                          }}
                        >
                          <Icon name="trash" size={14} />
                        </button>
                      </td>
                    ) : null}
                  </tr>
                ))}
                <SpacerRow height={win.bottom} colSpan={colCount} />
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
              const saved = (await saveRef(
                ds,
                entity,
                data,
                existing as RecordOf<RefEntity> | undefined,
              )) as unknown as Row;
              toast("success", t(existing ? "ref.saved" : "ref.added", { name: title(saved) }));
              await reload();
            } catch (e) {
              if (e instanceof ConflictError) {
                await reload();
                return t("common.conflict");
              }
              if (e instanceof ValidationError) return errorText(e);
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
                    await deactivateRef(ds, entity, deleting.row as RecordOf<RefEntity>);
                  } catch (e) {
                    if (e instanceof ConflictError) {
                      await reload();
                      return t("common.conflict");
                    }
                    return errorText(e);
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
              await deleteRef(ds, entity, deleting.row as RecordOf<RefEntity>);
            } catch (e) {
              if (e instanceof ConflictError) {
                await reload();
                return t("common.conflict");
              }
              return errorText(e);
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
