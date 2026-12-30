/**
 * Training (M15.4, decision 122): practise the whole way without SharePoint and SAP. The training app keeps its data in
 * the browser; its sample parts and quotes are only in the training build (decision 94: none in the real app).
 */
import type { Permission } from "../domain/permissions";
import { ENTITY_NAMES, type EntityName } from "../domain/schema";
import { trainingResults } from "../domain/training";
import type { NewRecord } from "../domain/types";
import { ValidationError } from "../repositories/errors";
import { ensureSeeded } from "../seed/load-seed";
import type { SeedFile } from "../seed/seed-format";
import type { DataService } from "./data-service";
import { takeSapFiles, type TakenFiles } from "./sap-results-service";
import { resultsFileName } from "./sap-robot-service";

/** training/training-data.json, made by `npm run training-data`. */
export type TrainingData = Pick<SeedFile, "format" | "entities">;

export async function fetchTrainingData(): Promise<TrainingData> {
  const res = await fetch(new URL("training/training-data.json", document.baseURI));
  if (!res.ok) throw new Error(`Training data not found (${res.status})`);
  return (await res.json()) as TrainingData;
}

function onlyTraining(ds: DataService) {
  if (!ds.training || !ds.wipe)
    throw new ValidationError("settings", [
      { field: "training", message: "This is only possible in the training app" },
    ]);
}

/** Is there anything to practise with? */
export const hasTrainingData = async (ds: DataService) =>
  (await ds.repo("parts").count()) + (await ds.repo("quotes").count()) > 0;

/** Everything starts again: reference data, users and the sample parts and quotes. */
export async function resetTraining(
  ds: DataService,
  loadSeed: () => Promise<SeedFile>,
  loadData: () => Promise<TrainingData> = fetchTrainingData,
): Promise<void> {
  onlyTraining(ds);
  // both files first: without them nothing is deleted
  const [seed, data] = await Promise.all([loadSeed(), loadData()]);
  await ds.wipe!(ENTITY_NAMES, true);
  await ensureSeeded(ds, () => Promise.resolve(seed));
  for (const [entity, rows] of Object.entries(data.entities) as [EntityName, NewRecord<EntityName>[]][])
    if (rows.length) await ds.repo(entity).bulkCreate(rows);
}

/** Plays SAP for a run: a made-up results file for its waiting parts, taken like a dropped one. */
export async function simulateSap(
  ds: DataService,
  runId: string,
  input: { user: string; can: (p: Permission) => boolean; now: Date },
): Promise<TakenFiles> {
  onlyTraining(ds);
  const run = await ds.repo("handovers").get(runId);
  const parts = await ds.repo("parts").all({ status: "in_handover", handover_batch_id: runId });
  if (!run || !parts.length)
    throw new ValidationError("handovers", [
      { field: "parts", message: "No part of this run is waiting for SAP" },
    ]);
  const created = await ds.repo("parts").all({ status: "created" });
  const text = trainingResults(
    parts,
    created.map((p) => p.sap_matnr ?? ""),
    input.now,
  );
  return takeSapFiles(
    ds,
    [{ name: resultsFileName(run.file_name), bytes: new TextEncoder().encode(text) }],
    input,
  );
}
