/**
 * The fill table (M9.14, decision 102): the lines of a quote as rows to fill in the app. A line gets its part only
 * when the table is saved, so a table that is closed again leaves nothing behind.
 */
import { checkForm } from "../domain/fill-table";
import { fromForm, PART_FIELD_DEFS, toForm, type FormValues } from "../domain/part-form";
import type { NewRecord, RecordOf } from "../domain/types";
import { validateRecord, type FieldIssue } from "../domain/validate-record";
import { ValidationError, reasonOf } from "../repositories/errors";
import { eachAtOnce } from "./at-once";
import type { DataService } from "./data-service";
import type { PartLists } from "./part-rules";
import { savePartForm } from "./parts-service";
import {
  createDraft,
  draftParts,
  partsOfLines,
  type PartDraft,
  type PartInput,
  type Quote,
  type QuoteLineRec,
} from "./quote-service";

type Part = RecordOf<"parts">;

export interface FillSource {
  key: string;
  /** the line it comes from; null: a part of this quote without a line */
  line: QuoteLineRec | null;
  /** null until it is saved the first time */
  part: Part | null;
  /** the values it starts with: the part, or what was read from the line */
  values: Part | NewRecord<"parts">;
}

export interface FillSources {
  rows: FillSource[];
  /** lines that are not in the table: sent or in SAP already, or no part can be made */
  left: { pos: string; status?: string; reason?: string }[];
}

const isDraftable = (l: QuoteLineRec) => !l.ats_matnr;

/** The rows for the lines (`only`: just these) and the parts of the quote that are not filled yet. */
export async function fillSources(
  ds: DataService,
  quote: Quote,
  lines: readonly QuoteLineRec[],
  input: Omit<PartInput, "sapSystem">,
  only?: ReadonlySet<string>,
): Promise<FillSources> {
  const wanted = lines.filter((l) => !only || only.has(l.id));
  const parts = await partsOfLines(ds, wanted);
  const fresh = wanted.filter((l) => !parts.has(l.id) && isDraftable(l)).map((l) => l.id);
  const { drafts, skipped } =
    fresh.length && input.can("parts.create")
      ? await draftParts(ds, quote.id, fresh, { ...input, sapSystem: "P50" })
      : { drafts: [], skipped: [] };
  const draftOf = new Map(drafts.map((d) => [d.line.id, d]));
  const out: FillSources = { rows: [], left: [] };
  const seen = new Set<string>();
  for (const line of wanted) {
    const part = parts.get(line.id) ?? null;
    const pos = line.pos ?? "";
    const draft = draftOf.get(line.id);
    if (part?.status === "to_fill") {
      // two lines can have the same part
      if (!seen.has(part.id)) out.rows.push({ key: line.id, line, part, values: part });
      seen.add(part.id);
    } else if (part) out.left.push({ pos, status: part.status });
    else if (draft) out.rows.push({ key: line.id, line, part: null, values: draft.data });
    else if (!isDraftable(line)) out.left.push({ pos, status: "created" });
    else out.left.push({ pos, reason: skipped.find((s) => s.line_id === line.id)?.reason });
  }
  if (!only) {
    const own = await ds.repo("parts").all({ quote_id: quote.id, status: "to_fill" });
    for (const part of own)
      if (!seen.has(part.id)) out.rows.push({ key: part.id, line: null, part, values: part });
  }
  return out;
}

export interface FillInput extends PartInput {
  lists: PartLists;
}
export interface FillRowInput {
  key: string;
  line: QuoteLineRec | null;
  part: Part | null;
  form: FormValues;
}
export interface FillSaved {
  /** the part of each saved row, by the key of the row */
  saved: Map<string, Part>;
  failed: { key: string; reason: string }[];
}

const rowName = (form: FormValues) => String(form.desc_en || form.mfr_part_no || "").trim();

/**
 * Saves the rows; unfinished ones too. A value that cannot be saved at all (a price that is no number) is refused
 * before anything is written. After that each row is saved on its own: one failure does not stop the others.
 */
export async function saveFillRows(
  ds: DataService,
  quoteId: string,
  rows: readonly FillRowInput[],
  input: FillInput,
): Promise<FillSaved> {
  if (!input.can("parts.edit"))
    throw new ValidationError("parts", [
      { field: "status", message: 'You do not have the right "parts.edit"' },
    ]);
  const out: FillSaved = { saved: new Map(), failed: [] };
  const fresh = rows.flatMap((r) => (!r.part && r.line ? [r.line.id] : []));
  // drafted again: someone else may have made one of these parts since the table was opened
  const { drafts, skipped } = fresh.length
    ? await draftParts(ds, quoteId, fresh, input)
    : { drafts: [], skipped: [] };
  const issues: FieldIssue[] = [];
  const work: {
    row: FillRowInput;
    draft?: PartDraft;
    data: NewRecord<"parts">;
    clean: Record<string, string>;
  }[] = [];
  for (const row of rows) {
    const draft = drafts.find((d) => d.line.id === row.line?.id);
    const base = row.part ?? draft?.data;
    if (!base) {
      const reason = skipped.find((s) => s.line_id === row.line?.id)?.reason ?? "";
      out.failed.push({ key: row.key, reason });
      continue;
    }
    const { clean } = checkForm(row.form, input.lists.rules);
    const { patch, bad } = fromForm(row.form, toForm(base), clean);
    const data = { ...base, ...patch };
    const wrong = [
      ...bad.map((field) => ({ field, message: "Not a number" })),
      ...validateRecord("parts", data).filter((i) => !bad.includes(i.field)),
    ];
    for (const i of wrong)
      issues.push({
        field: i.field,
        message: `${rowName(row.form)}: ${PART_FIELD_DEFS[i.field]?.label ?? i.field}: ${i.message}.`,
      });
    work.push({ row, draft, data, clean });
  }
  if (issues.length) throw new ValidationError("parts", issues);
  await eachAtOnce(work, async ({ row, draft, data, clean }) => {
    try {
      const part = row.part
        ? await savePartForm(ds, row.part, row.form, clean)
        : await createDraft(ds, draft!, data);
      out.saved.set(row.key, part);
    } catch (e) {
      out.failed.push({ key: row.key, reason: reasonOf(e) });
    }
  });
  return out;
}
