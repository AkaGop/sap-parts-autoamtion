/** M12.9: can the app keep files in a document library? Every step with one test file, which is deleted again. */
import type { LibraryClient } from "../repositories/sharepoint/library-client";

export const TRIAL_STEPS = ["create", "read", "replace", "readAgain", "remove", "gone"] as const;
export type TrialStep = (typeof TRIAL_STEPS)[number];

export interface TrialResult {
  step: TrialStep;
  ok: boolean;
  /** technical, for the developer */
  detail: string;
}

/** Bytes that break when somewhere on the way they are treated as text. */
const sample = (size: number, seed: number) =>
  Uint8Array.from({ length: size }, (_, i) => (i * 31 + seed + (i >> 8)) & 0xff);

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Stops at the first step that fails (the test file then stays in the library, its name says what it is). */
export async function tryLibrary(lib: LibraryClient, folder: string, now: Date): Promise<TrialResult[]> {
  const out: TrialResult[] = [];
  const first = sample(1_500_000, 7); // like a scanned quote
  const second = sample(20_000, 99);
  let id = "";
  const read = async (want: Uint8Array) => {
    const got = await lib.read(id);
    if (!same(got, want)) throw new Error(`other bytes came back: ${got.length} instead of ${want.length}`);
    return `${got.length} bytes`;
  };
  const steps: Record<TrialStep, () => Promise<string>> = {
    create: async () =>
      (id = await lib.create(
        folder,
        `SAP Parts test - can be deleted ${now.toISOString().replace(/[:.]/g, "-")}.bin`,
        first,
      )),
    read: () => read(first),
    replace: async () => (await lib.replace(id, second), "replaced"),
    readAgain: () => read(second),
    remove: async () => (await lib.remove(id), "deleted"),
    gone: async () => {
      const left = await lib.read(id).catch(() => null);
      if (left) throw new Error("the deleted file can still be read");
      return "not there any more";
    },
  };
  for (const step of TRIAL_STEPS)
    try {
      const from = Date.now();
      const detail = await steps[step]();
      out.push({ step, ok: true, detail: `${detail} (${Date.now() - from} ms)` });
    } catch (e) {
      out.push({ step, ok: false, detail: e instanceof Error ? e.message : String(e) });
      break;
    }
  return out;
}
