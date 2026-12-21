/** A results file exactly as create_in_sap.vbs writes it (same header, same escaping). */
import { esc, FORMAT_VERSION, RESULT_HEADERS, RESULTS_MAGIC } from "../../src/domain/sap-request";

/** One TAB separated results line. */
export function resultLine(v: {
  id: string;
  desc?: string;
  mfr?: string;
  matnr?: string;
  main?: string;
  nw?: string;
  unv?: string;
  status: string;
  message?: string;
  time?: string;
}): string {
  return [
    v.id,
    v.desc ?? "",
    v.mfr ?? "",
    v.matnr ?? "",
    v.main ?? "",
    v.nw ?? "",
    v.unv ?? "",
    v.status,
    v.message ?? "",
    v.time ?? "2026-12-07 09:41",
  ]
    .map(esc)
    .join("\t");
}

export const resultsFile = (...rows: string[]): Uint8Array =>
  new TextEncoder().encode(
    "\uFEFF" +
      [`${RESULTS_MAGIC}\t${FORMAT_VERSION}`, RESULT_HEADERS.join("\t"), ...rows].join("\r\n") +
      "\r\n",
  );
