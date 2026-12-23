/** SAP Monitor (decisions 90 and 95): the runs with their parts for the page; a run can be archived. */
import type { Permission } from "../domain/permissions";
import { monitorRows, rowsOf, runSummaries, type MonitorRow, type RunSummary } from "../domain/sap-monitor";
import type { RecordOf } from "../domain/types";
import { ValidationError } from "../repositories/errors";
import type { DataService } from "./data-service";
import { nameOf } from "./part-name";
import { robotBusy } from "./sap-robot-service";

export interface MonitorData {
  runs: RunSummary[];
  /** waiting or not created, but in no text file that is kept */
  others: MonitorRow[];
  parts: Map<string, RecordOf<"parts">>;
}

export async function loadMonitor(ds: DataService): Promise<MonitorData> {
  const [runs, list] = await Promise.all([ds.repo("handovers").all(), ds.repo("parts").all()]);
  const parts = new Map(list.map((p) => [p.id, p]));
  const rows = monitorRows(runs, list, (id) => nameOf(parts.get(id)!));
  return {
    runs: runSummaries(runs, rows),
    others: rowsOf(rows, "").filter((r) => r.last && r.outcome !== "created"),
    parts,
  };
}

/** Archive a run or bring it back. Its parts do not change. */
export async function setRunArchived(
  ds: DataService,
  runId: string,
  archived: boolean,
  input: { user: string; can: (p: Permission) => boolean; now?: Date },
): Promise<void> {
  if (!input.can("sap.import_results"))
    throw new ValidationError("handovers", [
      { field: "archived_at", message: "You cannot archive SAP runs" },
    ]);
  const h = await ds.repo("handovers").get(runId);
  if (!h) throw new ValidationError("handovers", [{ field: "id", message: "This run was not found" }]);
  if (archived && robotBusy(h))
    throw new ValidationError("handovers", [
      { field: "archived_at", message: "The SAP robot works on this run - wait for its results" },
    ]);
  await ds.repo("handovers").update(
    h.id,
    {
      archived_at: archived ? (input.now ?? new Date()).toISOString() : null,
      archived_by: archived ? input.user : null,
    },
    h.version,
  );
}
