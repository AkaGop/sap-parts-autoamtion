/**
 * The SAP robot (decisions 114 and 115): the button "Start SAP robot" marks a run as waiting; a Power Automate cloud
 * flow sees it, starts Power Automate Desktop on the user's PC, which runs create_in_sap.vbs with the run's text file.
 * The flow writes running / done / failed, the times and the results text back on the run (SAP_Handovers). The app
 * takes the results like a dropped results file. The script by hand stays (download the text file).
 */
import { robotSilent } from "../domain/sap-monitor";
import type { Permission } from "../domain/permissions";
import type { ROBOT_STATES } from "../domain/schema";
import { isResultsText } from "../domain/sap-request";
import type { RecordOf } from "../domain/types";
import { ValidationError, reasonOf } from "../repositories/errors";
import type { DataService } from "./data-service";
import { getSetting } from "./settings-service";
import { takeSapFiles, type TakenFiles } from "./sap-results-service";

type Run = RecordOf<"handovers">;
type RobotState = (typeof ROBOT_STATES)[number];

interface Input {
  user: string;
  can: (p: Permission) => boolean;
  now: Date;
}

/** The robot works on the run: no second start, no archive. */
export const robotBusy = (r: { robot_state?: string | null }) =>
  r.robot_state === "waiting" || r.robot_state === "running";

const refuse = (message: string): never => {
  throw new ValidationError("handovers", [{ field: "robot_state", message }]);
};

/** SAP_request_2026-12-22_1424_C48.txt -> SAP_results_2026-12-22_1424_C48.txt (the name the script gives it). */
export const resultsFileName = (request: string) => request.replace(/^SAP_request_/i, "SAP_results_");

/** The button is there when the robot is switched on and a flow can see the runs. */
export async function robotOn(ds: DataService): Promise<boolean> {
  return ds.flows && (await getSetting<boolean>(ds, "workflow.robot")) === true;
}

/** Why the robot cannot start this run now, or "". */
export function robotStartProblem(run: Run | null, waitingParts: number): string {
  if (!run) return "This run was not found - open SAP Monitor again";
  if (robotBusy(run)) return "The SAP robot already works on this run";
  if (run.archived_at) return "This run is archived - bring it back first";
  if (!waitingParts) return "No part of this run is waiting for SAP";
  return "";
}

/** The change is in the audit log like every update of the run. */
async function setRobot(ds: DataService, run: Run, state: RobotState | null) {
  await ds
    .repo("handovers")
    .update(
      run.id,
      { robot_state: state, robot_started_at: null, robot_finished_at: null, robot_result: null },
      run.version,
    );
}

/** Hand the run to the robot: it waits until the flow takes it. */
export async function startRobot(ds: DataService, runId: string, input: Input): Promise<void> {
  if (!input.can("sap.create")) refuse("You do not have the right to create parts in SAP");
  if (!ds.flows)
    refuse("The SAP robot needs the app on SharePoint - download the text file and run the script by hand");
  const run = await ds.repo("handovers").get(runId);
  const ids = new Set(Array.isArray(run?.part_ids) ? run.part_ids.map(String) : []);
  const waiting = (await ds.repo("parts").all({ status: "in_handover" })).filter(
    (p) => ids.has(p.id) && p.handover_batch_id === runId,
  ).length;
  const problem = robotStartProblem(run, waiting);
  if (problem) refuse(problem);
  if (!run!.content) refuse("The text file of this run is not kept - make a new one");
  await setRobot(ds, run!, "waiting");
}

/**
 * Take the run back: while the robot has not started it yet, or when it does not answer any more. The parts stay "Sent
 * to SAP"; the text file and the results file by hand go on as usual, and results that still come are taken.
 */
export async function cancelRobot(ds: DataService, runId: string, input: Input): Promise<void> {
  if (!input.can("sap.create")) refuse("You do not have the right to create parts in SAP");
  const run = await ds.repo("handovers").get(runId);
  if (!run) return refuse("This run was not found - open SAP Monitor again");
  const silent = robotSilent(
    {
      state: run.robot_state ?? "done",
      started: run.robot_started_at ?? "",
      since: run.modified_at,
    },
    Array.isArray(run.part_ids) ? run.part_ids.length : 0,
    input.now,
  );
  if (run.robot_state !== "waiting" && !silent)
    refuse("The SAP robot has already started - wait for its results");
  await setRobot(ds, run, null);
}

/** The robot finished after the last results were taken. */
const unread = (r: Run) =>
  (r.robot_state === "done" || r.robot_state === "failed") &&
  !!r.robot_finished_at &&
  (!r.imported_at || r.imported_at < r.robot_finished_at);

export interface RobotTaken extends TakenFiles {
  /** runs whose robot results were read now */
  read: string[];
}

/**
 * The results the robot handed back and that are not taken yet, saved at once (like a dropped results file). A run
 * without a results text (the flow failed before the script wrote one) keeps its message on the run.
 */
export async function takeRobotResults(ds: DataService, input: Input): Promise<RobotTaken> {
  const out: RobotTaken = {
    created: [],
    failed: [],
    unchanged: [],
    notTaken: [],
    runs: [],
    logs: [],
    problems: [],
    read: [],
  };
  if (!input.can("sap.import_results")) return out;
  const runs = (await ds.repo("handovers").all()).filter(unread);
  for (const r of runs) {
    // a short message of the flow is in the column; the results text needs `get` (it may come in pieces)
    if (r.robot_result && !isResultsText(r.robot_result)) continue;
    const full = await ds.repo("handovers").get(r.id);
    const text = full?.robot_result ?? "";
    if (!full || !unread(full) || !isResultsText(text)) continue;
    const name = resultsFileName(full.file_name);
    const got = await takeSapFiles(ds, [{ name, bytes: new TextEncoder().encode(text) }], input);
    out.created.push(...got.created);
    out.failed.push(...got.failed);
    out.unchanged.push(...got.unchanged);
    out.notTaken.push(...got.notTaken);
    out.problems.push(...got.problems);
    out.logs.push(...got.logs);
    for (const id of [...got.runs, r.id]) if (!out.runs.includes(id)) out.runs.push(id);
    // read: also when nothing changed, so the same results are not read again
    const now = await ds.repo("handovers").get(r.id);
    if (now) await ds.repo("handovers").update(now.id, { imported_at: input.now.toISOString() }, now.version);
    out.read.push(r.id);
  }
  return out;
}

export interface RobotStarts {
  /** text files the robot will run */
  started: string[];
  /** text files the robot could not take, with the reason (the page saves them on the PC instead) */
  failed: { file: string; reason: string }[];
}

/** "Save and start SAP robot" on the Parts page: the new text files go to the robot instead of the PC. */
export async function startRobotFor(
  ds: DataService,
  files: readonly { fileName: string; parts: readonly { handover_batch_id?: string | null }[] }[],
  input: Input,
): Promise<RobotStarts> {
  const out: RobotStarts = { started: [], failed: [] };
  for (const f of files)
    try {
      const runId = f.parts[0]?.handover_batch_id;
      if (!runId) refuse("The run of this text file was not found");
      await startRobot(ds, runId!, input);
      out.started.push(f.fileName);
    } catch (e) {
      const reason = reasonOf(e);
      out.failed.push({ file: f.fileName, reason });
    }
  return out;
}
