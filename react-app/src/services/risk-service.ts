/** The decisions about risk parts (decision 130): one row of SAP_RiskDecisions per part of the dashboard. */
import { cleanDecision, openAnswers, type RiskDecision, type SavedDecision } from "../domain/risk-decision";
import { ConflictError, ValidationError } from "../repositories/errors";
import { requireRight, type DataService } from "./data-service";

/** The key is the id of the part (ListPart.id). Empty while the list does not exist. */
export async function riskDecisions(ds: DataService): Promise<Map<string, SavedDecision>> {
  return new Map((await ds.repo("riskDecisions").all()).map((d) => [d.part, d as SavedDecision]));
}

/** `seen` = the row the person looked at: somebody else decided in the meantime -> ConflictError, nothing is lost. */
export async function saveDecision(
  ds: DataService,
  part: { id: string; name: string },
  decision: RiskDecision,
  seen: { id: string; version: number } | null,
): Promise<void> {
  requireRight(ds, "risks.decide", "riskDecisions");
  const open = openAnswers(decision);
  if (open.length)
    throw new ValidationError(
      "riskDecisions",
      open.map((field) => ({ field, message: "Fill this in" })),
    );
  const fields = { ...cleanDecision(decision), stops: !!decision.stops, name: part.name };
  const repo = ds.repo("riskDecisions");
  if (seen) {
    await repo.update(seen.id, fields, seen.version);
    return;
  }
  ds.refresh();
  const [now] = await repo.all({ part: part.id });
  if (now) throw new ConflictError("riskDecisions", now.id, 0, now);
  await repo.create({ part: part.id, ...fields });
}
