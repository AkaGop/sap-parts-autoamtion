/** Helper for the SAP results tests: writes the results file as create_in_sap.vbs does. */
import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";

/** "YYYY-MM-DD HH:mm" (local time, as the script writes it) one minute from now - always after the upload. */
function processedNow(): string {
  const d = new Date(Date.now() + 60_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const HEAD = [
  "App ID",
  "Description EN (max 40)",
  "Mfr Part Number",
  "SAP Material No",
  "Main record",
  "Val. type NEW",
  "Val. type UNV",
  "Status",
  "Message",
  "Processed at",
  "Seconds",
];

/** The log the script writes into the results file (script 2026-12-15 and newer). */
function logOf(
  path: string,
  parts: { name: string; no: string; matnr: string; german: boolean }[],
): string[] {
  const at = "15.12.2026 11:48:15  ";
  return [
    `${at}Request file: C:\\Users\\kelly\\Downloads\\${basename(path)}  (script version 2026-12-15)`,
    ...parts.flatMap((p) => [
      `${at}Part: ${p.name}  (${p.no})`,
      `${at}  searched '${p.no}': 0 hit(s)`,
      `${at}  searched '*${p.name.split(" ").join("*")}*': 0 hit(s)`,
      `${at}  PO text EN written: ${p.no} / ${p.name} / `,
      `${at}  PO text DE written: ${p.no} / Deutscher Name / `,
      ...(p.matnr
        ? [
            `${at}  material ${p.matnr} created`,
            `${at}  PO text EN in SAP: OK (${p.no} ${p.german ? "Deutscher Name" : p.name})`,
          ]
        : []),
      `${at}  time: 41.5 s (duplicate check 12.5 s, main record 20.0 s, NEW 4.0 s, UNV 5.0 s)`,
    ]),
    `${at}Whole run: 90.0 s (1.5 min), screen reading: json`,
  ];
}

/**
 * Write SAP_results_....txt for a request file like create_in_sap.vbs does. Rows are numbered as in the old
 * Excel file: 2 = first part of the request, 3 = second part. `log`: with the log in the same file; `german`: SAP
 * shows the German PO text where the English one should be.
 */
export async function fillResults(
  path: string,
  rows: Record<
    number,
    { matnr?: string; status: string; message?: string; seconds?: string; german?: boolean }
  >,
  log = false,
): Promise<string> {
  const request = readFileSync(path, "utf8")
    .split("\r\n")
    .map((l) => l.split("\t"));
  const ids = request.filter((f) => f[0] === "part").map((f) => f[1]!);
  const names = request.filter((f) => f[0] === "part").map((f) => f[2]!);
  const numbers = request.filter((f) => f[0] === "info" && f[1] === "mfr_part_no").map((f) => f[2] ?? "");
  const lines = ["SAP-PARTS-RESULTS\t1", HEAD.join("\t")];
  for (const [r, v] of Object.entries(rows)) {
    const ok = v.matnr ? "OK" : "";
    lines.push(
      [
        ids[Number(r) - 2],
        "",
        "",
        v.matnr ?? "",
        ok,
        ok,
        ok,
        v.status,
        v.message ?? "",
        processedNow(),
        v.seconds ?? "",
      ].join("\t"),
    );
  }
  if (log)
    lines.push(
      "SAP-PARTS-LOG",
      ...logOf(
        path,
        Object.entries(rows).map(([r, v]) => ({
          name: names[Number(r) - 2]!,
          no: numbers[Number(r) - 2] ?? "",
          matnr: v.matnr ?? "",
          german: !!v.german,
        })),
      ),
    );
  const out = path.replace(/SAP_request_/, "SAP_results_");
  writeFileSync(out, "\uFEFF" + lines.join("\r\n") + "\r\n", "utf8");
  return out;
}
