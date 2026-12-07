/**
 * Test data for the SAP script speed test (M8.2d, decision 80): copies of the parts that are Ready for SAP,
 * as many as asked for, Ready for SAP in C48. Every batch gets its own run code, so description and Mfr part
 * number are new in SAP and the duplicate check does not stop them. Local mode only (test data).
 * M8.2e (decision 81): 3 parts per batch (the user: more takes too long), and a new batch first removes the test parts of earlier batches that
 * are still Ready for SAP, so a request file never holds two batches (C48 run of 2026-12-07 had 100 parts).
 */
import { SYSTEM_FIELDS } from "../domain/schema";
import type { NewRecord, Part } from "../domain/types";
import type { DataService } from "../services/data-service";

/** SAP short text (MAKTX) is 40 characters. */
const DESC_MAX = 40;

/** Parts per batch: enough to see the times per step, short enough for a test run. */
export const SAP_TEST_COUNT = 3;

/** "... T1A2B03": the end of the description of a test part. */
export const TEST_TAG = / T[0-9A-Z]{4}\d{2}$/;

/** Four letters/digits that change every second: "T" + run code + number marks a test part. */
export function runCode(now = Date.now()): string {
  return Math.floor(now / 1000)
    .toString(36)
    .slice(-4)
    .toUpperCase();
}

/** The copies, without saving them (pure, tested). */
export function makeSapTestParts(
  templates: Part[],
  count: number,
  system: string,
  run: string,
): NewRecord<"parts">[] {
  if (!templates.length) throw new Error("No part is Ready for SAP to copy - reset the test data first");
  return Array.from({ length: count }, (_, i) => {
    const t = templates[i % templates.length]! as unknown as Record<string, unknown>;
    const tag = `T${run}${String(i + 1).padStart(2, "0")}`;
    const copy: Record<string, unknown> = { ...t };
    for (const k of Object.keys(SYSTEM_FIELDS)) delete copy[k]; // id, version, created / modified: set by the app
    for (const k of Object.keys(copy)) if (k.startsWith("sap_")) delete copy[k];
    const base = String(t.desc_en ?? "Test part");
    copy.desc_en = `${base.slice(0, DESC_MAX - tag.length - 1).trimEnd()} ${tag}`;
    if (t.desc_de)
      copy.desc_de = `${String(t.desc_de)
        .slice(0, DESC_MAX - tag.length - 1)
        .trimEnd()} ${tag}`;
    copy.mfr_part_no = `${String(t.mfr_part_no ?? "TEST")}-${tag}`;
    copy.status = "ready_for_sap";
    copy.sap_system = system;
    return copy as NewRecord<"parts">;
  });
}

/**
 * Removes the earlier test parts that are still Ready for SAP (not sent yet), then adds the new copies.
 * Test parts SAP already answered for stay (their SAP number is kept). Returns counts and the run code.
 */
export async function addSapTestParts(ds: DataService, count = SAP_TEST_COUNT, system = "C48") {
  if (!ds.wipe) throw new Error("Test parts can only be added to the test data (local mode)");
  const ready = await ds.repo("parts").all({ status: "ready_for_sap" });
  const isTest = (p: Part) => TEST_TAG.test(String(p.desc_en ?? ""));
  const old = ready.filter(isTest);
  for (const p of old) await ds.repo("parts").remove(p.id, p.version);
  const templates = ready.filter((p) => !isTest(p)); // never copy a copy
  const run = runCode();
  const n = await ds.repo("parts").bulkCreate(makeSapTestParts(templates, count, system, run));
  return { count: n, run, removed: old.length };
}
