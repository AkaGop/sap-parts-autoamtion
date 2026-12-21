/** What SAP Monitor does: take results files, make a new text file, archive runs and finished quotes. */
import { useState } from "react";
import { useApp } from "../../app/AppContext";
import { quoteStages } from "../../domain/quote-stage";
import type { RunSummary } from "../../domain/sap-monitor";
import { t } from "../../i18n/t";
import { archiveQuote, isArchived, type Quote } from "../../services/quote-service";
import { requestFilesFor, sentFile } from "../../services/sap-export-service";
import { loadMonitor, setRunArchived } from "../../services/sap-monitor-service";
import { takeSapFiles } from "../../services/sap-results-service";
import { useConfirm } from "../../ui/Confirm";
import { downloadBlob } from "../../ui/download";
import { useToast } from "../../ui/Toasts";
import { errorText, useLoad } from "../../ui/useLoad";
import { saveSapFile } from "../parts/sap-file";
import { quoteTitle } from "../quotes/quote-format";
import { when } from "./RunPanel";

export function useSapRuns() {
  const { ds, can, access } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const load = useLoad(() => loadMonitor(ds), [ds]);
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

  /** Results files are saved at once. `onRuns`: the runs they belong to. */
  const takeFiles = (files: File[], onRuns: (runIds: string[]) => void) =>
    guarded(async () => {
      const dropped = await Promise.all(
        files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })),
      );
      const r = await takeSapFiles(ds, dropped, { user, can, now: new Date() });
      setNotSaved([
        ...r.problems.map((p) => t("monitor.fileProblem", p)),
        ...r.notTaken.map((p) => t("monitor.fileProblem", { name: p.name, problem: p.note })),
      ]);
      if (r.created.length || r.failed.length)
        toast("success", t("monitor.saved", { created: r.created.length, failed: r.failed.length }));
      else if (r.logs.length) toast("success", t("monitor.logSaved"));
      else if (!r.problems.length && !r.notTaken.length) toast("info", t("monitor.nothingNew"));
      onRuns(r.runs);
      load.retry();
      await findFinished([...r.created, ...r.failed]);
    });

  /** Not created last time: a new text file, when the reason is out of the way. */
  const newFile = (ids: string[]) =>
    guarded(async () => {
      const p50 = ids.some((id) => load.data?.parts.get(id)?.sap_system === "P50");
      if (p50 && !(await confirm({ message: t("toFill.sapP50"), action: t("monitor.newFileAction") })))
        return;
      const r = await requestFilesFor(ds, ids, { user, can, now: new Date() });
      r.files.forEach(saveSapFile);
      if (r.files.length)
        toast("success", t("board.textSaved", { file: r.files.map((f) => f.fileName).join(", ") }));
      for (const f of r.failed) toast("error", t("toFill.sapFailed", f));
      load.retry();
    });

  const download = (runId: string) =>
    guarded(async () => {
      const f = await sentFile(ds, { handover_batch_id: runId });
      downloadBlob(new Blob([f.bytes as BlobPart], { type: f.mime }), f.name);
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
    notSaved,
    closeNotSaved: () => setNotSaved([]),
    finished,
    takeFiles,
    newFile,
    download,
    archiveRun,
    archiveDone,
    changedByHand,
  };
}
