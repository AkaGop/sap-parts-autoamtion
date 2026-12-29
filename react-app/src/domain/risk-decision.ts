/**
 * What the team decided about a part with a long delivery and no minimum stock (decision 130): does it stop a machine,
 * what do we do, who does it and until when. Pure; the list on the page is in pages/dashboard/RiskList.tsx.
 */
export const RISK_ACTIONS = ["stock", "early", "second", "repair", "accept"] as const;
export type RiskAction = (typeof RISK_ACTIONS)[number];

export interface RiskDecision {
  stops: boolean | null;
  action: RiskAction | null;
  who: string | null;
  /** YYYY-MM-DD */
  until: string | null;
  done: boolean | null;
  note: string | null;
}

/** As it is stored: with the row it has to be saved on. */
export type SavedDecision = RiskDecision & { id: string; version: number };

/** In the order in which the team should look at them. */
export const RISK_STATES = ["none", "overdue", "planned", "accepted", "closed"] as const;
export type RiskState = (typeof RISK_STATES)[number];

/**
 * An accepted risk is decided, but the machine still waits: it stays open for management. Closed is only what stops no
 * machine, or where the work is done.
 */
export function riskState(d: RiskDecision | null | undefined, today: string): RiskState {
  if (!d) return "none";
  if (d.stops === false) return "closed";
  if (d.action === "accept") return "accepted";
  if (!d.action) return "none";
  if (d.done) return "closed";
  return d.until && d.until < today ? "overdue" : "planned";
}

export const isClosed = (d: RiskDecision | null | undefined) => riskState(d, "") === "closed";

/** What does not fit the answers above it is left out: no action when no machine stops, no date for an accepted risk. */
export function cleanDecision(d: RiskDecision): RiskDecision {
  const text = (v: string | null) => v?.trim() || null;
  const acts = d.stops === true;
  const works = acts && d.action !== "accept";
  return {
    stops: d.stops,
    action: acts ? d.action : null,
    who: acts ? text(d.who) : null,
    until: works ? text(d.until) : null,
    done: works && !!d.done,
    note: text(d.note),
  };
}

/** The fields that are still open. */
export function openAnswers(d: RiskDecision): (keyof RiskDecision)[] {
  const c = cleanDecision(d);
  if (c.stops === null) return ["stops"];
  if (!c.stops) return [];
  return [
    ...(c.action ? [] : (["action"] as const)),
    ...(c.who ? [] : (["who"] as const)),
    ...(c.until || c.action === "accept" ? [] : (["until"] as const)),
  ];
}
