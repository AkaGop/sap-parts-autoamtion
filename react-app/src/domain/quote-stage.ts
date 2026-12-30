/**
 * Where a quote stands (M9.8, decisions 92 and 93): worked out from the parts made from it. One line per quote on
 * the Parts page shows every count that is not 0; a quote is done when all its parts are created in SAP or
 * already there. Cancelled parts do not count.
 */
export interface StagePart {
  id: string;
  status: string;
  quote_id?: string | null;
  sap_message?: string | null;
  handover_batch_id?: string | null;
}

export interface QuoteStage {
  /** parts made from the quote, without the cancelled ones */
  parts: number;
  /** wait for the filled Excel */
  toFill: string[];
  /** complete, but no text file was made yet */
  noFile: string[];
  /** in a text file, no result yet */
  waiting: string[];
  /** SAP did not create them */
  failed: string[];
  /** found in SAP, nothing to create */
  duplicate: string[];
  created: string[];
  /** the text files (runs) of the parts still waiting */
  runs: string[];
  done: boolean;
}

const ALREADY = /^already in sap/i;

export function quoteStage(parts: readonly StagePart[]): QuoteStage {
  const s: QuoteStage = {
    parts: 0,
    toFill: [],
    noFile: [],
    waiting: [],
    failed: [],
    duplicate: [],
    created: [],
    runs: [],
    done: false,
  };
  for (const p of parts) {
    if (p.status === "cancelled") continue;
    s.parts++;
    if (p.status === "created") s.created.push(p.id);
    else if (p.status === "in_handover") {
      s.waiting.push(p.id);
      if (p.handover_batch_id && !s.runs.includes(p.handover_batch_id)) s.runs.push(p.handover_batch_id);
    } else if (p.status === "ready_for_sap")
      (!p.sap_message ? s.noFile : ALREADY.test(p.sap_message) ? s.duplicate : s.failed).push(p.id);
    else s.toFill.push(p.id);
  }
  s.done = s.parts > 0 && s.created.length + s.duplicate.length === s.parts;
  return s;
}

/** quote id -> where it stands; quotes without parts are not in the map */
export function quoteStages(parts: readonly StagePart[]): Map<string, QuoteStage> {
  const by = new Map<string, StagePart[]>();
  for (const p of parts) if (p.quote_id) by.set(p.quote_id, [...(by.get(p.quote_id) ?? []), p]);
  return new Map([...by].map(([id, list]) => [id, quoteStage(list)]));
}
