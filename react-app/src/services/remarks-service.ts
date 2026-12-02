/**
 * Remarks of a part (M3.5): an append-only log in the remarks field, one line per remark
 * "YYYY-MM-DD name: text" (send back adds its reason the same way). Anyone working on parts may add one, in
 * every status (decision 57); old remarks are never changed.
 */
import type { Permission } from "../domain/permissions";
import type { RecordOf } from "../domain/types";
import { ValidationError } from "../repositories/errors";
import type { DataService } from "./data-service";

export const MAX_REMARK = 500;
const WRITERS: Permission[] = [
  "parts.edit",
  "parts.approve",
  "parts.send_back",
  "parts.cancel",
  "parts.admin_correct",
];

export interface Remark {
  date: string;
  by: string;
  text: string;
}

/** The remarks text as lines; a line without "date name:" (old free text) is kept as text only. */
export function parseRemarks(text: string | null | undefined): Remark[] {
  return (text ?? "")
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => {
      const m = /^(\d{4}-\d{2}-\d{2}) ([^:\s]+): (.*)$/.exec(l);
      return m ? { date: m[1]!, by: m[2]!, text: m[3]! } : { date: "", by: "", text: l };
    });
}

export const canRemark = (can: (p: Permission) => boolean) => WRITERS.some(can);

export async function addRemark(
  ds: DataService,
  part: RecordOf<"parts">,
  text: string,
  input: { user: string; can: (p: Permission) => boolean; now?: Date },
): Promise<RecordOf<"parts">> {
  const clean = text.replace(/\s+/g, " ").trim();
  const issues: { field: string; message: string }[] = [];
  if (!canRemark(input.can)) issues.push({ field: "remarks", message: "You cannot add remarks to parts" });
  if (!clean) issues.push({ field: "remarks", message: "Write a remark first" });
  if (clean.length > MAX_REMARK)
    issues.push({ field: "remarks", message: `At most ${MAX_REMARK} characters (now ${clean.length})` });
  if (issues.length) throw new ValidationError("parts", issues);
  const line = `${(input.now ?? new Date()).toISOString().slice(0, 10)} ${input.user}: ${clean}`;
  return ds
    .repo("parts")
    .update(part.id, { remarks: part.remarks ? `${part.remarks}\n${line}` : line } as never, part.version);
}
