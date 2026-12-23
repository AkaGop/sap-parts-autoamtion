/**
 * Training (M15.4): what SAP could have said about the parts of a run, as a results file like the one of
 * create_in_sap.vbs. The numbers are made up: they start with 999, and every message says TRAINING.
 */
import { esc, FORMAT_VERSION, RESULT_HEADERS, RESULTS_MAGIC } from "./sap-request";

export interface TrainingPart {
  id: string;
  desc_en?: string | null;
  mfr_part_no?: string | null;
  /** what SAP said last time: a part refused once is created the next time */
  sap_message?: string | null;
}

/** First line of every text file for SAP in training: create_in_sap.vbs refuses a file that starts with it. */
export const TRAINING_MARK = "TRAINING - NOT FOR SAP";

const CHECK = "TRAINING: created, but the PO text in German could not be saved. Please check it in SAP";
const FAILED = "TRAINING: Material group 3602 does not exist or is locked. Nothing was created";

const two = (n: number) => String(n).padStart(2, "0");

/**
 * Most parts are created, from three parts on one with "please check", and from two on one is refused. `used`: numbers
 * that are taken already.
 */
export function trainingResults(parts: readonly TrainingPart[], used: readonly string[], now: Date): string {
  let next = Math.max(9_990_000, ...used.map(Number).filter((n) => n >= 9_990_000 && n < 9_999_999)) + 1;
  const lastFirst = [...parts].reverse();
  const fails = parts.length > 1 ? lastFirst.find((p) => !p.sap_message) : undefined;
  const checks = parts.length > 2 ? lastFirst.find((p) => p !== fails) : undefined;
  const time = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}:${two(now.getMinutes())}`;
  const rows = parts.map((p) => {
    const said =
      p === fails
        ? ["", "", "", "", "ERROR", FAILED]
        : [
            String(next++),
            "OK",
            "OK",
            p === checks ? "FAILED" : "OK",
            p === checks ? "PARTIAL" : "OK",
            p === checks ? CHECK : "",
          ];
    return [p.id, p.desc_en ?? "", p.mfr_part_no ?? "", ...said, time].map(esc).join("\t");
  });
  return ["\uFEFF" + `${RESULTS_MAGIC}\t${FORMAT_VERSION}`, RESULT_HEADERS.join("\t"), ...rows, ""].join(
    "\r\n",
  );
}
