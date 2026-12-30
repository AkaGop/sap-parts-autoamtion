/**
 * Load the spare part list people kept in Excel into the master list (decision 127): read, show what would happen, save.
 * It can be loaded again at any time: new rows are added, changed cells are saved, nothing is deleted.
 */
import {
  compareList,
  readSpareList,
  type Finding,
  type ListComparison,
  type StoredRow,
} from "../domain/spare-list";
import { ValidationError } from "../repositories/errors";
import { eachAtOnce } from "./at-once";
import { requireRight, type DataService } from "./data-service";
import { readMarkedSheets } from "./excel-read";

export const MAX_SPARE_LIST_BYTES = 50 * 1024 * 1024;
/** Rows saved between two messages about the progress. */
const STEP = 200;

export interface SpareListPreview extends ListComparison {
  file: string;
  sheet: string;
  rows: number;
  findings: Finding[];
}

const refuse = (message: string): never => {
  throw new ValidationError("masterList", [{ field: "file", message }]);
};

/** Reads the file and compares it with the master list. Changes nothing. */
export async function openSpareList(
  ds: DataService,
  name: string,
  bytes: Uint8Array,
): Promise<SpareListPreview> {
  if (bytes.length > MAX_SPARE_LIST_BYTES) refuse("The file is larger than 50 MB");
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b)
    refuse("This is not an Excel file (.xlsx). Open the list in Excel and save it as .xlsx");
  const found = (await readMarkedSheets(bytes))
    .flatMap((s) => {
      const list = readSpareList(s.rows, s.struck);
      return list ? [{ sheet: s.name, list }] : [];
    })
    .sort((a, b) => b.list.records.length - a.list.records.length)[0];
  if (!found)
    return refuse(
      "No spare part list found. A sheet needs the columns Supplier product description, Spare part supplier and Spare part price",
    );
  if (!found.list.records.length) refuse(`The sheet ${found.sheet} has no parts`);
  ds.refresh();
  const stored = (await ds.repo("masterList").all()) as unknown as StoredRow[];
  return {
    file: name,
    sheet: found.sheet,
    rows: found.list.records.length,
    findings: found.list.findings,
    ...compareList(found.list.records, stored),
  };
}

/** Saves what the preview showed. After a stop: load the same file again, it goes on where it stopped. */
export async function saveSpareList(
  ds: DataService,
  p: SpareListPreview,
  progress: (done: number) => void = () => {},
): Promise<{ added: number; changed: number }> {
  requireRight(ds, "masterlist.edit", "masterList");
  const repo = ds.repo("masterList");
  let done = 0;
  for (let i = 0; i < p.added.length; i += STEP) {
    const some = p.added.slice(i, i + STEP);
    await repo.bulkCreate(some as never, { anyOrder: true });
    progress((done += some.length));
  }
  await eachAtOnce(p.changed, async (c) => {
    await repo.update(c.row.id, c.patch as never, c.row.version);
    progress(++done);
  });
  const result = { added: p.added.length, changed: p.changed.length };
  await ds.log({
    entity: "masterList",
    record_id: "*",
    action: "import",
    summary: `Loaded ${p.file}: ${result.added} new, ${result.changed} changed, ${p.unchanged + p.own} as before`,
  });
  return result;
}
