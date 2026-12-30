/**
 * Start fresh (M12.3, decision 124): deletes all test work before go-live - parts, quotes, SAP runs, attachments, their
 * files, the audit log and the error log. Reference data, settings, SAP profile, users, roles and imported master list
 * rows stay. Only while nothing went to P50, only with a backup made just before, only after typing the words.
 */
import type { EntityName } from "../domain/schema";
import { ValidationError } from "../repositories/errors";
import type { Backup } from "./backup-service";
import { requireRight, type DataService } from "./data-service";

export const START_FRESH_WORDS = "START FRESH";

/** What goes, what depends on something else first. The logs go last: until then they say what happened. */
const LISTS = [
  "quoteLines",
  "quotes",
  "attachments",
  "handovers",
  "parts",
  "errors",
  "audit",
] as const satisfies readonly EntityName[];

export interface FreshState {
  /** true = parts went to P50 (created there, or perhaps created: results not here yet): never delete them (decision 110) */
  p50: boolean;
  parts: number;
  quotes: number;
  runs: number;
}

export async function freshState(ds: DataService): Promise<FreshState> {
  ds.refresh();
  const [parts, quotes, runs] = await Promise.all([
    ds.repo("parts").all(),
    ds.repo("quotes").count(),
    ds.repo("handovers").count(),
  ]);
  return {
    p50: parts.some(
      (p) => p.sap_system === "P50" && (p.sap_matnr || p.status === "created" || p.status === "in_handover"),
    ),
    parts: parts.length,
    quotes,
    runs,
  };
}

/** The same rows in the same versions? */
const stamp = (rows: readonly { id?: unknown; version?: unknown }[] = []) =>
  rows
    .map((r) => `${r.id} ${r.version}`)
    .sort()
    .join("|");

const refuse = (message: string): never => {
  throw new ValidationError("settings", [{ field: "start_fresh", message }]);
};

/** `backup`: the one downloaded just before. If it stops on the way, it can be run again (with a new backup). */
export async function startFresh(
  ds: DataService,
  input: { typed: string; backup: Backup | null; user: string; now: Date },
): Promise<FreshState> {
  requireRight(ds, "settings.edit", "settings");
  requireRight(ds, "users.manage", "settings");
  if (!ds.wipe) return refuse("Start fresh is not possible with this storage");
  if (input.typed.trim() !== START_FRESH_WORDS) refuse(`Type ${START_FRESH_WORDS} to go on`);
  const state = await freshState(ds);
  if (state.p50)
    refuse("Parts were already sent to P50, the real SAP system: from now on nothing is deleted this way");
  for (const e of ["parts", "quotes", "handovers"] as const)
    if (stamp(input.backup?.entities[e]) !== stamp(await ds.repo(e).all()))
      refuse("The backup is missing or older than the last change - start again, it makes a new one");
  // rows of the master list that came from a part of the app; imported rows stay
  for (const r of await ds.repo("masterList").all())
    if (r.part_id) await ds.repo("masterList").remove(r.id, r.version);
  await ds.wipe(LISTS, true);
  await ds.log({
    entity: "settings",
    record_id: "*",
    action: "delete",
    summary: `Started fresh by ${input.user} on ${input.now.toISOString().slice(0, 10)}: ${state.quotes} quote(s) and ${state.parts} part(s) deleted`,
  });
  return state;
}
