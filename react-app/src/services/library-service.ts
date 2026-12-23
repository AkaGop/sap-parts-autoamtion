/**
 * Settings > Data: files of quotes and attachments in the SharePoint library SAP_Documents (M15.3). It is switched on
 * only after a trial with a test file worked. Files saved before stay readable where they are, until they are moved.
 */
import type { FileLibrary, MoveResult } from "../repositories/local/driver";
import { ValidationError } from "../repositories/errors";
import { LIBRARY } from "../repositories/sharepoint/library-files";
import { LIBRARY_KEY } from "../repositories/sharepoint/sharepoint-driver";
import { requireRight, type DataService } from "./data-service";
import { tryLibrary, type TrialResult } from "./library-trial";

function libraryOf(ds: DataService): FileLibrary {
  requireRight(ds, "settings.edit", "settings");
  if (!ds.library)
    throw new ValidationError("settings", [
      { field: "library", message: "The library is not connected to the app" },
    ]);
  return ds.library;
}

async function save(ds: DataService, on: boolean) {
  const [old] = await ds.repo("settings").all({ key: LIBRARY_KEY });
  if (old) await ds.repo("settings").update(old.id, { value: on }, old.version);
  else await ds.repo("settings").create({ key: LIBRARY_KEY, value: on });
}

/** Tries it first; switched on only when every step worked. Returns what the trial said. */
export async function startLibrary(ds: DataService, now: Date): Promise<TrialResult[]> {
  const trial = await tryLibrary(libraryOf(ds).client, `/${LIBRARY}`, now);
  if (trial.every((r) => r.ok)) await save(ds, true);
  return trial;
}

/** New files go to the list SAP_Files again; what is in the library stays there and is read from there. */
export async function stopLibrary(ds: DataService): Promise<void> {
  libraryOf(ds);
  await save(ds, false);
}

/** Moves the files still in SAP_Files. Each one is read back and compared before the old one is deleted. */
export async function moveToLibrary(
  ds: DataService,
  progress: (done: number, all: number) => void = () => undefined,
): Promise<MoveResult> {
  const library = libraryOf(ds);
  if (!(await library.isOn()))
    throw new ValidationError("settings", [{ field: "library", message: "Switch the library on first" }]);
  const r = await library.move(progress);
  if (r.moved || r.left.length)
    await ds.log({
      entity: "settings",
      record_id: "*",
      action: "update",
      summary: `Moved ${r.moved} file(s) to the library ${LIBRARY}, ${r.left.length} left`,
    });
  return r;
}
