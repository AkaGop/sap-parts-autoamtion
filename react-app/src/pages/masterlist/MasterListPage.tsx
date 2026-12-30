/** Master spare part list (M5.4): every part created in SAP (P50 by default), search, people columns, Export to Excel. */
import { useMemo, useState } from "react";
import { useApp } from "../../app/AppContext";
import { t } from "../../i18n/t";
import {
  exportMasterList,
  listMaster,
  updatePeopleFields,
  type MasterRow,
} from "../../services/masterlist-service";
import { XLSX_MIME } from "../../services/sap-export-service";
import { hrefFor } from "../../shell/routes";
import { Dialog, Field } from "../../ui/Dialog";
import { downloadBlob } from "../../ui/download";
import { Icon } from "../../ui/Icon";
import { SpacerRow } from "../../ui/SpacerRow";
import { useVirtualRows } from "../../ui/useVirtualRows";
import { Empty, PageHead, Panel } from "../../ui/kit";
import { ListLoad } from "./ListLoad";
import { errorText, LoadFailed, useLoad } from "../../ui/useLoad";
import { useToast } from "../../ui/Toasts";

/** Columns shown (the export has all 24 columns of the master file). */
const COLS: { key: keyof MasterRow; label: string; num?: boolean }[] = [
  { key: "item_no", label: "Item no.", num: true },
  { key: "sap_matnr", label: "AT&S SAP number" },
  { key: "supplier_description", label: "Supplier product description" },
  { key: "supplier_part_no", label: "Supplier spare part number" },
  { key: "manufacturer", label: "Spare part manufacturer" },
  { key: "quantity", label: "Quantity", num: true },
  { key: "unit", label: "Unit" },
  { key: "moq", label: "MOQ", num: true },
  { key: "price", label: "Spare part price", num: true },
  { key: "lead_time", label: "Lead time", num: true },
  { key: "min_stock", label: "Suggested minimum stock", num: true },
  { key: "part_type", label: "Type" },
  { key: "date", label: "Date" },
  { key: "supplier", label: "Spare part supplier" },
  { key: "country_origin", label: "Country of origin" },
  { key: "machine_manufacturer", label: "Machine manufacturer" },
  { key: "mnt_engineer", label: "MNT engineer" },
  { key: "comments", label: "Comments" },
];
const PEOPLE: { key: string; label: string }[] = [
  { key: "standard_designation", label: "Standard designation" },
  { key: "storage_conditions", label: "Special storage conditions" },
  { key: "comments", label: "Comments" },
  { key: "transfer_flag", label: "Transfer SAP spare part list" },
];

const cell = (v: unknown) => {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return v.toLocaleString("en", { maximumFractionDigits: 4 });
  return String(v);
};

export function MasterListPage() {
  const { ds, can } = useApp();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<MasterRow | null>(null);
  const [loading, setLoading] = useState(false);
  const { data: rows, error, retry } = useLoad(() => listMaster(ds), [ds]);
  // the search text of each row is built once per load, not on every key press (thousands of rows)
  const hay = useMemo(
    () =>
      new Map(
        (rows ?? []).map((r) => [
          r.id,
          COLS.map((c) => cell(r[c.key]))
            .join(" ")
            .toLowerCase(),
        ]),
      ),
    [rows],
  );
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return (rows ?? []).filter((r) => {
      const h = hay.get(r.id) ?? "";
      return words.every((w) => h.includes(w));
    });
  }, [rows, hay, q]);
  // only the rows in view are drawn (same helper as the parts list): the list grows with every created part
  const { win, bind } = useVirtualRows(true, shown.length, [q]);
  const editable = can("masterlist.edit");

  async function download() {
    try {
      const r = await exportMasterList(ds, new Date());
      downloadBlob(new Blob([r.bytes as BlobPart], { type: XLSX_MIME }), r.fileName);
      toast("success", t("ml.exported", { count: r.rows, file: r.fileName }));
    } catch (e) {
      toast("error", errorText(e));
    }
  }

  return (
    <>
      <PageHead title={t("nav.masterList")} sub={t("page.masterList.sub")}>
        {editable ? (
          <button type="button" className="btn" onClick={() => setLoading(true)}>
            <Icon name="upload" size={14} />
            {t("listload.open")}
          </button>
        ) : null}
        <button type="button" className="btn btn-primary" onClick={() => void download()}>
          <Icon name="download" size={14} />
          {t("ml.export")}
        </button>
      </PageHead>
      {loading ? <ListLoad onClose={() => setLoading(false)} onLoaded={retry} /> : null}
      {editing ? (
        <PeopleDialog
          row={editing}
          onClose={() => setEditing(null)}
          onSave={async (patch) => {
            try {
              await updatePeopleFields(ds, editing, patch, can);
              toast("success", t("ml.saved", { item: editing.item_no ?? "" }));
              retry();
            } catch (e) {
              return errorText(e);
            }
          }}
        />
      ) : null}
      <Panel title={t("ml.title", { count: rows?.length ?? 0 })} icon="archive">
        {error ? (
          <LoadFailed error={error} retry={retry} />
        ) : !rows ? (
          <p className="hint">{t("common.loading")}</p>
        ) : !rows.length ? (
          <Empty icon="inbox" title={t("ml.empty")} text={t("ml.emptyHint")} />
        ) : (
          <>
            <div className="field ml-search">
              <label htmlFor="ml-search">{t("common.search")}</label>
              <input id="ml-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <div {...bind} className="table-wrap tall">
              <table className="grid ref-grid" data-testid="master-list">
                <thead>
                  <tr>
                    {COLS.map((c) => (
                      <th key={c.key} scope="col">
                        {c.label}
                      </th>
                    ))}
                    {editable ? <th scope="col">{t("sap.col.actions")}</th> : null}
                  </tr>
                </thead>
                <tbody>
                  <SpacerRow height={win.top} colSpan={COLS.length + (editable ? 1 : 0)} />
                  {shown.slice(win.first, win.last).map((r) => (
                    <tr key={r.id} data-row={r.id}>
                      {COLS.map((c) => (
                        <td key={c.key} className={c.num ? "num" : undefined}>
                          {c.key === "sap_matnr" && r.part_id ? (
                            <a href={hrefFor("parts", r.part_id)}>{r.sap_matnr}</a>
                          ) : (
                            cell(r[c.key])
                          )}
                        </td>
                      ))}
                      {editable ? (
                        <td>
                          <button
                            type="button"
                            className="btn btn-sm"
                            aria-label={t("ml.editRow", { item: r.item_no ?? "" })}
                            onClick={() => setEditing(r)}
                          >
                            <Icon name="edit" size={14} />
                            {t("common.edit")}
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                  <SpacerRow height={win.bottom} colSpan={COLS.length + (editable ? 1 : 0)} />
                </tbody>
              </table>
            </div>
          </>
        )}
      </Panel>
    </>
  );
}

function PeopleDialog({
  row,
  onClose,
  onSave,
}: {
  row: MasterRow;
  onClose: () => void;
  onSave: (patch: Record<string, string>) => Promise<string | void>;
}) {
  const [vals, setVals] = useState<Record<string, string>>(
    Object.fromEntries(PEOPLE.map((p) => [p.key, String((row as Record<string, unknown>)[p.key] ?? "")])),
  );
  return (
    <Dialog
      title={t("ml.editTitle", { item: row.item_no ?? "", matnr: row.sap_matnr ?? "" })}
      onClose={onClose}
      onSubmit={() => onSave(vals)}
    >
      <p className="hint">{t("ml.editHint")}</p>
      {PEOPLE.map((p) => (
        <Field key={p.key} label={p.label} htmlFor={`ml-${p.key}`}>
          <input
            id={`ml-${p.key}`}
            maxLength={255}
            value={vals[p.key] ?? ""}
            onChange={(e) => setVals((v) => ({ ...v, [p.key]: e.target.value }))}
          />
        </Field>
      ))}
    </Dialog>
  );
}
