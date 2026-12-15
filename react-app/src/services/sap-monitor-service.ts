/** SAP Monitor (M9.7): loads the runs and the parts for domain/sap-monitor.ts. */
import { monitorRows, runSummaries, type MonitorRow, type RunSummary } from "../domain/sap-monitor";
import type { RecordOf } from "../domain/types";
import type { DataService } from "./data-service";
import { nameOf } from "./part-name";

export interface MonitorData {
  rows: MonitorRow[];
  runs: RunSummary[];
  parts: Map<string, RecordOf<"parts">>;
  /** parts Ready for SAP: they still need a file for the script */
  ready: number;
}

export async function loadMonitor(ds: DataService): Promise<MonitorData> {
  const [runs, list] = await Promise.all([ds.repo("handovers").all(), ds.repo("parts").all()]);
  const parts = new Map(list.map((p) => [p.id, p]));
  const rows = monitorRows(runs, list, (id) => nameOf(parts.get(id)!));
  return {
    rows,
    runs: runSummaries(runs, rows),
    parts,
    ready: list.filter((p) => p.status === "ready_for_sap").length,
  };
}
