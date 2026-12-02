/** One reference list: search, sortable columns, add / edit / delete (right ref.edit). */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "../../app/AppContext";
import { refTable, type RefEntity } from "../../domain/reference-config";
import { SCHEMA, type FieldDef } from "../../domain/schema";
import { t } from "../../i18n/t";
import { ConflictError, ValidationError } from "../../repositories/errors";
import { deleteRef, saveRef } from "../../services/reference-service";
import { Dialog } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { Empty, Panel } from "../../ui/kit";
import { useToast } from "../../ui/Toasts";
import { cellText, compareCells, matches, type Row } from "./ref-format";
import { RecordDialog } from "./RecordDialog";
import { UseForTry } from "./UseForTry";

/** Rows drawn at once; big lists get a virtual scroller in M2.2. */
export const MAX_ROWS = 300;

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
  const [rows, setRows] = useState<Row[] | null>(null);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState(cfg.sort);
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);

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

  if (!rows) return <p className="hint">{t("common.loading")}</p>;
  const title = (r: Row) => cellText(undefined, r[def.title]);

  return (
    <>
      {entity === "toolLines" ? <UseForTry rows={rows} /> : null}
      <Panel
        title={def.label}
        icon={cfg.icon}
        actions={
          editable ? (
            <button type="button" className="btn-primary btn-sm" onClick={() => setEditing("new")}>
              <Icon name="plus" size={14} />
              {t("ref.add")}
            </button>
          ) : null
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
          <div className="table-wrap tall">
            <table className="grid ref-grid" data-entity={entity}>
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
                {shown.slice(0, MAX_ROWS).map((r) => (
                  <tr key={r.id} data-row={title(r)}>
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
                          onClick={() => setDeleting(r)}
                        >
                          <Icon name="trash" size={14} />
                        </button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {shown.length > MAX_ROWS ? (
          <p className="hint">{t("ref.more", { count: MAX_ROWS, total: shown.length })}</p>
        ) : null}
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
      {deleting ? (
        <Dialog
          title={t("ref.deleteTitle", { name: title(deleting) })}
          danger
          submitLabel={t("common.delete")}
          onClose={() => setDeleting(null)}
          onSubmit={async () => {
            try {
              await deleteRef(ds, entity, deleting as never);
            } catch (e) {
              if (e instanceof ConflictError) {
                await reload();
                return t("common.conflict");
              }
              return errText(e);
            }
            toast("success", t("ref.deleted", { name: title(deleting) }));
            await reload();
          }}
        >
          <p>{t("ref.deleteText", { name: title(deleting), list: def.label })}</p>
        </Dialog>
      ) : null}
    </>
  );
}

function Cell({ def, value }: { def?: FieldDef; value: unknown }) {
  if (def?.type === "bool")
    return (
      <td>
        <span className={`chip ${value ? "ok" : "neutral"}`}>
          {value ? t("common.active") : t("common.inactive")}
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
