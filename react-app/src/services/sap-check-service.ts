/**
 * Check against SAP (M15.1): reads the list a person exported from SAP (MB52), compares it with the parts and the master
 * list (domain/sap-check.ts) and keeps the figures of the last 60 checks in one row of SAP_Settings. It changes no part.
 */
import {
  compareWithSap,
  findTable,
  guessHeader,
  KEPT_RUNS,
  readSapList,
  withChosen,
  type CheckField,
  type CheckPart,
  type CheckResult,
  type CheckRun,
  type FoundTable,
} from "../domain/sap-check";
import type { Rows } from "../domain/reference-parsers";
import { ConflictError, ValidationError } from "../repositories/errors";
import { requireRight, type DataService } from "./data-service";
import { readWorkbook } from "./excel-read";
import { loadProfile } from "./sap-profile-service";

export const SAP_CHECK_KEY = "_sapCheck";
export const MAX_LIST_BYTES = 50 * 1024 * 1024;

interface Kept {
  runs: CheckRun[];
  /** the headers a person chose for a column */
  columns: Partial<Record<CheckField, string>>;
}

const row = async (ds: DataService) => (await ds.repo("settings").all({ key: SAP_CHECK_KEY }))[0];

const keptOf = (value: unknown): Kept => {
  const v = (value ?? {}) as Partial<Kept>;
  return { runs: Array.isArray(v.runs) ? v.runs : [], columns: v.columns ?? {} };
};

/** The checks so far, newest first. */
export const sapChecks = async (ds: DataService): Promise<CheckRun[]> => keptOf((await row(ds))?.value).runs;

const refuse = (message: string): never => {
  throw new ValidationError("settings", [{ field: "file", message }]);
};

/** SAP also saves lists as text with tabs, often called .xls. */
function textRows(bytes: Uint8Array): Rows {
  const utf16 = bytes[0] === 0xff && bytes[1] === 0xfe;
  let text: string;
  try {
    text = new TextDecoder(utf16 ? "utf-16le" : "utf-8", { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder("windows-1252").decode(bytes);
  }
  if (!text.includes("\t"))
    refuse(
      "This file cannot be read. In SAP choose Export > Spreadsheet and save it as an Excel file (.xlsx)",
    );
  return text.split(/\r?\n/).map((l) => l.split("\t"));
}

export interface OpenedList {
  file: { name: string; size: number; sha256: string };
  rows: Rows;
  table: FoundTable;
  /** columns that are needed and were not found */
  open: CheckField[];
}

const needed = (t: FoundTable): CheckField[] =>
  (["matnr", "description"] as const).filter((f) => t.map[f] === undefined);

export async function openSapList(ds: DataService, name: string, bytes: Uint8Array): Promise<OpenedList> {
  if (bytes.length > MAX_LIST_BYTES) refuse("The file is larger than 50 MB");
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf)
    refuse("This is an old Excel file (.xls). Open it in Excel and save it as .xlsx");
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  const sheets = zip ? Object.values(await readWorkbook(bytes)) : [textRows(bytes)];
  const { columns } = keptOf((await row(ds))?.value);
  const found = sheets
    .flatMap((rows) => {
      const table = findTable(rows);
      return table ? [{ rows, table }] : [];
    })
    .sort((a, b) => Object.keys(b.table.map).length - Object.keys(a.table.map).length)[0];
  const rows = found?.rows ?? sheets.find((s) => s.length) ?? [];
  if (!rows.some((r) => r.length)) refuse("The file is empty");
  const table = withChosen(found?.table ?? guessHeader(rows), columns);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
  const sha256 = [...hash].map((b) => b.toString(16).padStart(2, "0")).join("");
  return { file: { name, size: bytes.length, sha256 }, rows, table, open: needed(table) };
}

export interface CheckReport extends CheckResult {
  run: CheckRun;
  otherPlants: number;
}

/** Writes the figures; when somebody else checked in the same moment, once more on their row. */
async function keep(ds: DataService, run: CheckRun, columns: Kept["columns"]) {
  for (let tries = 0; ; tries++) {
    ds.refresh();
    const old = await row(ds);
    const kept = keptOf(old?.value);
    const value = { runs: [run, ...kept.runs].slice(0, KEPT_RUNS), columns: { ...kept.columns, ...columns } };
    try {
      if (old) await ds.repo("settings").update(old.id, { value }, old.version);
      else await ds.repo("settings").create({ key: SAP_CHECK_KEY, value });
      return;
    } catch (e) {
      if (!(e instanceof ConflictError) || tries >= 2) throw e;
    }
  }
}

/** `chosen`: columns a person picked, by their place in the file. */
export async function runSapCheck(
  ds: DataService,
  list: OpenedList,
  chosen: Partial<Record<CheckField, number>>,
  input: { user: string; now: Date },
): Promise<CheckReport> {
  requireRight(ds, "sap.check", "settings");
  const table: FoundTable = { ...list.table, map: { ...list.table.map, ...chosen } };
  if (needed(table).length) refuse("Choose the columns with the material number and the description");
  const plant = (await loadProfile(ds))?.plant ?? "0230";
  const { materials, otherPlants } = readSapList(list.rows, table, plant);
  if (!materials.length)
    refuse(
      otherPlants
        ? `The file has no material of plant ${plant}`
        : "The file has no material numbers in the chosen column",
    );
  ds.refresh();
  const [parts, master] = await Promise.all([ds.repo("parts").all(), ds.repo("masterList").all()]);
  const result = compareWithSap(
    materials,
    parts as unknown as CheckPart[],
    master.map((m) => m.sap_matnr),
  );
  const run: CheckRun = {
    at: input.now.toISOString(),
    by: input.user,
    file: list.file.name,
    size: list.file.size,
    sha256: list.file.sha256,
    materials: materials.length,
    missing: result.missing.length,
    unknown: result.unknown.length,
    different: result.different.length,
    waiting: result.waiting.length,
    incomplete: result.incomplete,
  };
  const names = Object.entries(chosen).map(([f, at]) => [f, table.headers[at] ?? ""]);
  await keep(ds, run, Object.fromEntries(names.filter(([, h]) => h)) as Kept["columns"]);
  return { ...result, run, otherPlants };
}
