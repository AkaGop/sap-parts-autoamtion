/**
 * What SAP Monitor does: take results files, make a new text file, start the SAP robot and take its results, archive
 * runs and finished quotes.
 */
import { useEffect, useState } from "react";
import { useApp } from "../../app/AppContext";
import { useSaveSapFiles } from "../../app/SapFiles";
import { quoteStages } from "../../domain/quote-stage";
import type { RunSummary } from "../../domain/sap-monitor";
import { t } from "../../i18n/t";
import { archiveQuote, isArchived, type Quote } from "../../services/quote-service";
import { repairRuns, requestFilesFor, sentFile } from "../../services/sap-export-service";
import { loadMonitor, setRunArchived } from "../../services/sap-monitor-service";
import { takeSapFiles, type TakenFiles } from "../../services/sap-results-service";
import { simulateSap } from "../../services/training-service";
import {
  cancelRobot,
  robotBusy,
  robotByFolder,
  robotOn,
  robotTakes,
  startRobot,
  takeRobotResults,
} from "../../services/sap-robot-service";
import { useConfirm } from "../../ui/Confirm";
import { useToast } from "../../ui/Toasts";
import { errorText, useLoad } from "../../ui/useLoad";
import { quoteTitle } from "../quotes/quote-format";
import { when } from "./RunPanel";

/** How often SAP Monitor looks at the robot while it works on a run. */
export const ROBOT_POLL_MS = 20_000;

export function useSapRuns() {
  const { ds, can, access } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const saveSapFiles = useSaveSapFiles();
  const load = useLoad(async () => {
    // parts of a text file that was never finished (the app was closed) come back first
    const back = await repairRuns(ds, { can, now: new Date() });
    if (back) toast("info", t("monitor.repaired", { count: back }));
    return loadMonitor(ds);
  }, [ds]);
  const robot = useLoad(async () => ({ on: await robotOn(ds), byFolder: await robotByFolder(ds) }), [ds]);
  const [busy, setBusy] = useState(false);
  /** what the dropped files held that was not taken, with the reason */
  const [notSaved, setNotSaved] = useState<string[]>([]);
  /** quotes the last results finished: the app offers to archive them */
  const [finished, setFinished] = useState<Quote[]>([]);
  const user = access.email || "local";

  async function guarded(work: () => Promise<void>) {
    setBusy(true);
    try {
      await work();
    } catch (e) {
      toast("error", errorText(e));
    } finally {
      setBusy(false);
    }
  }

  /** Which quotes of these parts are done now? */
  async function findFinished(partIds: string[]) {
    const all = await ds.repo("parts").all();
    const stages = quoteStages(all);
    const ids = new Set(all.filter((p) => p.quote_id && partIds.includes(p.id)).map((p) => p.quote_id!));
    const found = await Promise.all(
      [...ids].filter((id) => stages.get(id)?.done).map((id) => ds.repo("quotes").get(id)),
    );
    setFinished(found.filter((q): q is Quote => !!q && !isArchived(q)));
  }

  const showNotSaved = (r: TakenFiles) =>
    setNotSaved([
      ...r.problems.map((p) => t("monitor.fileProblem", p)),
      ...r.notTaken.map((p) => t("monitor.fileProblem", { name: p.name, problem: p.note })),
    ]);

  /** Results files are saved at once. `onRuns`: the runs they belong to. */
  const takeFiles = (files: File[], onRuns: (runIds: string[]) => void) =>
    guarded(async () => {
      const dropped = await Promise.all(
        files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })),
      );
      await taken(await takeSapFiles(ds, dropped, { user, can, now: new Date() }), onRuns);
    });

  /** Training: SAP is played, its answers are taken like a dropped file. */
  const simulate = (runId: string, onRuns: (runIds: string[]) => void) =>
    guarded(async () => taken(await simulateSap(ds, runId, { user, can, now: new Date() }), onRuns));

  async function taken(r: TakenFiles, onRuns: (runIds: string[]) => void) {
    showNotSaved(r);
    if (r.created.length || r.failed.length)
      toast("success", t("monitor.saved", { created: r.created.length, failed: r.failed.length }));
    else if (r.logs.length) toast("success", t("monitor.logSaved"));
    else if (!r.problems.length && !r.notTaken.length) toast("info", t("monitor.nothingNew"));
    onRuns(r.runs);
    load.retry();
    await findFinished([...r.created, ...r.failed]);
  }

  /** Not created last time: a new text file, when the reason is out of the way. */
  const newFile = (ids: string[]) =>
    guarded(async () => {
      const p50 = ids.some((id) => load.data?.parts.get(id)?.sap_system === "P50");
      if (p50 && !(await confirm({ message: t("toFill.sapP50"), action: t("monitor.newFileAction") })))
        return;
      const r = await requestFilesFor(ds, ids, { user, can, now: new Date() });
      saveSapFiles(r.files);
      if (r.files.length)
        toast("success", t("board.textSaved", { file: r.files.map((f) => f.fileName).join(", ") }));
      for (const f of r.failed) toast("error", t("toFill.sapFailed", f));
      load.retry();
    });

  /** What the robot handed back is saved at once, like a dropped results file. `refresh`: load the runs anyway. */
  async function robotResults(refresh: boolean) {
    try {
      const r = await takeRobotResults(ds, { user, can, now: new Date() });
      if (r.read.length) {
        showNotSaved(r);
        toast("success", t("monitor.robotSaved", { created: r.created.length, failed: r.failed.length }));
        await findFinished([...r.created, ...r.failed]);
      }
      if (r.read.length || refresh) load.retry();
    } catch (e) {
      toast("error", errorText(e));
    }
  }

  const robotWorking = !!load.data?.runs.some((r) => r.robot && robotBusy({ robot_state: r.robot.state }));
  // on opening the page and when the robot stops: results that came meanwhile
  useEffect(() => {
    void robotResults(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ds, robotWorking]);
  // while the robot works: look again every 20 seconds
  useEffect(() => {
    if (!robotWorking) return;
    const timer = setInterval(() => void robotResults(true), ROBOT_POLL_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ds, robotWorking]);

  const startRobotRun = (r: RunSummary) =>
    guarded(async () => {
      if (
        r.system === "P50" &&
        !(await confirm({ message: t("monitor.robotP50"), action: t("monitor.robotStart") }))
      )
        return;
      await startRobot(ds, r.id, { user, can, now: new Date() });
      toast("success", t("monitor.robotStarted"));
      load.retry();
    });

  const cancelRobotRun = (r: RunSummary) =>
    guarded(async () => {
      // it had started: it may still be at work, or start later when the PC is on again
      if (
        r.robot?.state === "running" &&
        !(await confirm({
          message: t("monitor.robotGiveUpConfirm"),
          action: t("monitor.robotGiveUp"),
          danger: true,
        }))
      )
        return;
      await cancelRobot(ds, r.id, { user, can, now: new Date() });
      toast("success", t("monitor.robotCancelled"));
      load.retry();
    });

  const download = (runId: string) =>
    guarded(async () => {
      const f = await sentFile(ds, { handover_batch_id: runId });
      saveSapFiles([{ fileName: f.name, bytes: f.bytes, mime: f.mime }]);
    });

  /** `onDone`: the run is in the archive, or back. */
  const archiveRun = (r: RunSummary, onDone: () => void) =>
    guarded(async () => {
      const message = t("monitor.archiveOpen", { count: r.waiting });
      if (!r.archived && r.waiting && !(await confirm({ message, action: t("monitor.archive") }))) return;
      await setRunArchived(ds, r.id, !r.archived, { user, can, now: new Date() });
      toast("success", t(r.archived ? "monitor.restoredToast" : "monitor.archivedToast", { at: when(r.at) }));
      onDone();
      load.retry();
    });

  const archiveDone = (q: Quote) =>
    guarded(async () => {
      await archiveQuote(ds, q, { can, user });
      setFinished((x) => x.filter((y) => y.id !== q.id));
      toast("success", t("quotes.archived", { name: quoteTitle(q) }));
    });

  /** A part was finished by hand: load again, and see whether its quote is done. */
  const changedByHand = (partId?: string) => {
    load.retry();
    if (partId) findFinished([partId]).catch((e: unknown) => toast("error", errorText(e)));
  };

  return {
    load,
    busy,
    /** the SAP robot is switched on and works in this SAP system */
    robotFor: (system: string) => !!robot.data?.on && robotTakes(system, robot.data.byFolder),
    startRobotRun,
    cancelRobotRun,
    notSaved,
    closeNotSaved: () => setNotSaved([]),
    finished,
    takeFiles,
    simulate,
    newFile,
    download,
    archiveRun,
    archiveDone,
    changedByHand,
  };
}
