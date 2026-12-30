/**
 * Master spare part list (M5.4, decision 66): one row per part created in SAP, added automatically when the part
 * gets its SAP number (Python MasterList.add, only for the systems in "Master list systems"), shown on the
 * Master list page and exported to Excel in the layout of Spare_Part_Master_List_HTB3.xlsx (versioned name).
 */
import ExcelJS from "exceljs";
import {
  buildEntry,
  DEFAULT_MACHINE_NAMES,
  entryToRecord,
  MASTER_LAYOUT,
  MASTER_VALUES,
  PEOPLE_FIELDS,
  recordToRow,
} from "../domain/master-list";
import type { Permission } from "../domain/permissions";
import { partToRow } from "../domain/sap-values";
import type { RecordOf } from "../domain/types";
import { ValidationError, reasonOf } from "../repositories/errors";
import type { DataService } from "./data-service";
import { HEADER_FILL } from "./export-service";
import { saveRef } from "./reference-service";
import { loadProfile } from "./sap-profile-service";
import { loadSettings } from "./settings-service";

type Part = RecordOf<"parts">;
export type MasterRow = RecordOf<"masterList">;

const localDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** The names of before the list existed: from the SAP profile, else those of the Python tool. */
const namesOfBefore = async (ds: DataService) => {
  const values = (await loadProfile(ds))?.values as Record<string, { value?: unknown }> | null | undefined;
  return String(values?.machine_manufacturer_names?.value ?? "").trim() || DEFAULT_MACHINE_NAMES;
};

/** "NAME=Manufacturer;..." from the reference list; while that is empty, the names of before. */
export async function machineNames(ds: DataService): Promise<string> {
  const rows = await ds.repo("machineNames").all();
  return rows.length ? rows.map((r) => `${r.use_for}=${r.manufacturer}`).join(";") : namesOfBefore(ds);
}

/** Puts the names of before into the empty reference list. Can be repeated: names already there stay. */
export async function takeOverMachineNames(ds: DataService): Promise<number> {
  const have = new Set((await ds.repo("machineNames").all()).map((r) => r.use_for));
  let added = 0;
  for (const pair of (await namesOfBefore(ds)).split(";")) {
    const [name = "", manufacturer = ""] = pair.split("=").map((x) => x.trim());
    const use_for = name.toUpperCase();
    if (!use_for || !manufacturer || have.has(use_for)) continue;
    have.add(use_for);
    await saveRef(ds, "machineNames", { use_for, manufacturer });
    added++;
  }
  return added;
}

/**
 * Add the created part to the master list. Never throws (like Python): returns a note for the log.
 */
export async function addToMasterList(
  ds: DataService,
  part: Part,
  input: { user: string; now: Date },
): Promise<string> {
  try {
    if (!part.sap_matnr) return "master list: no SAP number";
    const snap = await loadSettings(ds);
    const systems = snap.values["masterList.systems"]?.value;
    const list = Array.isArray(systems) ? systems.map((s) => String(s).toUpperCase()) : ["P50"];
    if (!list.includes(String(part.sap_system ?? "").toUpperCase()))
      return `master list: not written (system ${part.sap_system || "?"} is not in master_list_systems)`;
    const repo = ds.repo("masterList");
    const have = await repo.all({ sap_matnr: part.sap_matnr });
    if (have.length) return `master list: already in the master list (item ${have[0]!.item_no ?? "?"})`;
    const no = String(part.manufacturer_no ?? "").trim();
    const sup = no ? (await ds.repo("suppliers").all({ supplier_no: no }))[0] : undefined;
    const row = {
      ...partToRow(part as unknown as Record<string, unknown>),
      part_category: part.part_category ?? "",
      src_desc: part.src_desc ?? "",
      src_mfr_part: part.src_mfr_part ?? "",
      src_qty: part.src_qty ?? "",
      mnt_engineer: part.mnt_engineer ?? "",
      src_ref: part.src_ref ?? "",
    };
    const entry = buildEntry(row, part.sap_matnr, {
      machineNames: await machineNames(ds),
      supplierName: () => sup?.name ?? "",
      sapUser: input.user,
      today: localDate(input.now),
      system: part.sap_system ?? "",
      useFor: String(part.use_for ?? ""),
      windowsUser: input.user,
    });
    const all = await repo.all();
    const itemNo = Math.max(0, ...all.map((r) => Number(r.item_no) || 0)) + 1;
    await repo.create({
      ...entryToRecord(entry),
      item_no: itemNo,
      part_id: part.id,
      sap_system: part.sap_system,
    });
    return `master list: added (item ${itemNo})`;
  } catch (e) {
    return `master list: could not write (${reasonOf(e)})`;
  }
}

/** Rows by item number. */
export async function listMaster(ds: DataService): Promise<MasterRow[]> {
  const rows = await ds.repo("masterList").all();
  return rows.sort((a, b) => (Number(a.item_no) || 0) - (Number(b.item_no) || 0) || a.id.localeCompare(b.id));
}

/** The columns people fill (Standard designation, storage conditions, comments, transfer flag). */
export async function updatePeopleFields(
  ds: DataService,
  row: MasterRow,
  patch: Record<string, string>,
  can: (p: Permission) => boolean,
): Promise<MasterRow> {
  if (!can("masterlist.edit"))
    throw new ValidationError("masterList", [
      { field: "comments", message: "You cannot edit the master list" },
    ]);
  const allowed = new Set(Object.values(PEOPLE_FIELDS));
  const clean: Record<string, string | null> = {};
  for (const [k, v] of Object.entries(patch)) if (allowed.has(k)) clean[k] = v.trim() || null;
  return ds.repo("masterList").update(row.id, clean, row.version);
}

export const MASTER_FILE_STEM = "Spare_Part_Master_List_HTB3";

/** The list as Excel in the master file layout, plus the sheet "Columns (tool)" so Python can keep appending. */
export async function buildMasterWorkbook(rows: readonly MasterRow[]): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "SAP Parts Automation";
  const ws = wb.addWorksheet("Spare Parts List", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.addRow(MASTER_LAYOUT.map(([h]) => h));
  const dateCol = MASTER_LAYOUT.findIndex(([, k]) => k === "date") + 1;
  for (const r of rows) {
    const values = recordToRow(r as unknown as Record<string, unknown>);
    const xr = ws.addRow(values);
    const d = values[dateCol - 1];
    if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
      const [y, m, day] = d.split("-").map(Number) as [number, number, number];
      xr.getCell(dateCol).value = new Date(Date.UTC(y, m - 1, day));
      xr.getCell(dateCol).numFmt = "DD.MM.YYYY";
    }
  }
  ws.getRow(1).eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
    c.alignment = { wrapText: true, vertical: "middle" };
  });
  MASTER_LAYOUT.forEach(([h], i) => (ws.getColumn(i + 1).width = Math.min(40, Math.max(10, h.length + 2))));
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: MASTER_LAYOUT.length } };
  const cols = wb.addWorksheet("Columns (tool)");
  cols.addRow([
    "Column header in 'Spare Parts List'",
    "Tool value (empty = filled by people)",
    "What the tool writes",
  ]);
  for (const [h, k] of MASTER_LAYOUT)
    cols.addRow([h, k || null, k ? (MASTER_VALUES[k] ?? null) : "filled by people"]);
  cols.getColumn(1).width = 34;
  cols.getColumn(2).width = 24;
  cols.getColumn(3).width = 70;
  return new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}

/** Export with a versioned name: Spare_Part_Master_List_HTB3_2026-12-02_v3.xlsx (v = n-th export). */
export async function exportMasterList(
  ds: DataService,
  now: Date,
): Promise<{ fileName: string; bytes: Uint8Array; rows: number }> {
  const rows = await listMaster(ds);
  const audit = await ds.repo("audit").all({ entity: "masterList" });
  const version = audit.filter((a) => a.action === "export").length + 1;
  const fileName = `${ds.training ? "TRAINING_" : ""}${MASTER_FILE_STEM}_${localDate(now)}_v${version}.xlsx`;
  const bytes = await buildMasterWorkbook(rows);
  await ds.log({
    entity: "masterList",
    record_id: "*",
    action: "export",
    summary: `Exported ${rows.length} rows to ${fileName}`,
  });
  return { fileName, bytes, rows: rows.length };
}
