/**
 * The log of create_in_sap.vbs (decision 95): what was searched in SAP before a part was created, the seconds per
 * step, the PO text SAP shows, and where a run stopped. Since script 2026-12-15 the log is the second half of the
 * results file; before, it is the file SAP_log_....txt. `explain` turns the script's message into short findings.
 */

export interface Finding {
  /** text monitor.find.<k> */
  k: FindingKey;
  v?: string;
}
export const CHECK_KEYS = [
  "classMissing",
  "classStatus",
  "poGerman",
  "poOther",
  "poMissing",
  "checkMm02",
  "useFor",
  "similar",
  "popup",
  "other",
] as const;
export const NOTE_KEYS = [
  "classEmpty",
  "cut",
  "deNotRead",
  "price",
  "valueKey",
  "thereNew",
  "thereUnv",
] as const;
export type FindingKey = (typeof CHECK_KEYS)[number] | (typeof NOTE_KEYS)[number];

/** Something the user should look at in SAP (the rest is only said). */
export const isCheck = (f: Finding) => (CHECK_KEYS as readonly string[]).includes(f.k);

/**
 * Class fields nobody fills: SAP shows them as mandatory, but they are empty in every part made so far, also in the
 * Python tool ("left empty, agreed" in its Defaults sheet). Decision 101.
 */
const LEFT_EMPTY = new Set(["Material", "Material Group", "Material Number"]);

/** Longest text kept per finding: a run of many parts has to fit into one SharePoint field. */
const MAX_TEXT = 160;
const short = (s: string) => {
  const v = s.replace(/\s+/g, " ").trim();
  return v.length > MAX_TEXT ? `${v.slice(0, MAX_TEXT - 1)}…` : v;
};

/** The message column of the results file, e.g. "class status 3 (...) | Check the data ... | ...". */
export function explain(message: string | null | undefined): Finding[] {
  const out: Finding[] = [];
  const add = (k: FindingKey, v?: string) => {
    const f: Finding = v === undefined ? { k } : { k, v: short(v) };
    if (!out.some((o) => o.k === f.k && o.v === f.v)) out.push(f);
  };
  const addClass = (names: string[]) => {
    const missing = names.filter((n) => !LEFT_EMPTY.has(n));
    if (missing.length) add("classMissing", missing.join(", "));
    const agreed = names.filter((n) => LEFT_EMPTY.has(n));
    if (agreed.length) add("classEmpty", agreed.join(", "));
  };
  let rest = message ?? "";
  // "class status 3 (mandatory empty: Material*; Material Group*; )"
  rest = rest.replace(
    /class status \S+ \(mandatory empty: (.*?)(?:; ?)?\)(?= \| |$)/g,
    (_, names: string) => {
      const list = names.split(";").map((n) => n.replace(/\*\s*$/, "").trim());
      addClass(list.filter(Boolean));
      return "";
    },
  );
  // "class status 3: Classification | MsgType | Message text | E | Required attribute "ECL_BAA563001 Interior diameter" was not | ..."
  rest = rest.replace(
    /class status \S+:\s*(.*?)(?= \| (?:Check the data|With price|\(German PO|PO TEXT|PO text|German PO|CHECK IN|NEW was|UNV was|popup:)|$)/g,
    (_, said: string) => {
      const names = [...said.matchAll(/Required attribute "(?:ECL_\S+\s+)?([^"]+)"/g)].map((m) => m[1]!);
      if (names.length) addClass(names);
      else add("classStatus", said);
      return "";
    },
  );
  for (const raw of rest.split(" | ")) {
    const s = raw.replace(/^[\s|]+|[\s|]+$/g, "");
    if (!s) continue;
    const cut = /^'(.+)' cut to (\d+) characters$/.exec(s);
    const there = /^(NEW|UNV) was already in SAP/.exec(s);
    if (cut) add("cut", `${cut[1]} (${cut[2]})`);
    else if (there) add(there[1] === "NEW" ? "thereNew" : "thereUnv");
    else if (/^\(German PO text not checked/.test(s)) add("deNotRead");
    else if (/price control V, enter a moving/i.test(s)) add("price");
    else if (/purchasing value key/i.test(s)) add("valueKey");
    else if (/^'Use for' NOT written/.test(s)) add("useFor");
    else if (/PO text|blank text|long text/i.test(s)) add("poMissing", s);
    else if (/^CHECK IN MM02:/.test(s)) add("checkMm02", s.replace(/^CHECK IN MM02:\s*/, ""));
    else if (/ similar|more with a similar/.test(s)) add("similar", s);
    else if (/^popup:/.test(s)) add("popup", s.replace(/^popup:\s*/, ""));
    else add("other", s);
  }
  return out;
}

export interface LogPart {
  name: string;
  part_no: string;
  matnr: string;
  /** what was searched in SAP and how many materials were found */
  searches: [string, number][];
  /** seconds per step, e.g. "main record" */
  steps: Record<string, number>;
  /** the PO text SAP shows is not the English one */
  po: Finding | null;
  /** the script finished this part */
  done: boolean;
}

export interface SapLog {
  /** name of the text file the run was started with */
  file: string;
  parts: LogPart[];
  /** whole run; null = the log ends before its summary */
  seconds: number | null;
  /** "" = ran to the end; else what stopped the script, "?" when the log just ends */
  stopped: string;
  /** the part that was not finished */
  stoppedAt: string;
}

/** Date and time in the format of the PC (15.12.2026 11:48:15, 12/15/2026 11:48:15 AM), then two spaces. */
const STAMP = /^\S.{5,12}\s\d{1,2}:\d{2}:\d{2}(?: [AP]M)?  ?/;

export function isLogText(text: string): boolean {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim());
  return !!lines[0] && STAMP.test(lines[0]) && lines.slice(0, 5).some((l) => l.includes("Request file: "));
}

const plain = (s: string) =>
  s
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .toLowerCase();

/** SAP shows the first 60 characters: are they the start of the text the script typed? */
function poFinding(shown: string, en: string, de: string): Finding | null {
  const s = plain(shown);
  const starts = (t: string) => !!t && (plain(t).startsWith(s) || s.startsWith(plain(t)));
  if (!s || !en || starts(en)) return null;
  return starts(de) ? { k: "poGerman", v: short(shown) } : { k: "poOther", v: short(shown) };
}

export function parseSapLog(text: string): SapLog {
  const log: SapLog = { file: "", parts: [], seconds: null, stopped: "", stoppedAt: "" };
  let part: LogPart | null = null;
  let po = { en: "", de: "" };
  let ended = true;
  for (const raw of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if (!STAMP.test(raw)) continue;
    const s = raw.replace(STAMP, "").trim();
    let m: RegExpExecArray | null;
    if ((m = /^Request file: (.*?)(?:\s+\(script version .*\))?$/.exec(s))) {
      // started again with the same file: the last run says whether it got to the end
      log.file = m[1]!.split(/[\\/]/).pop()!;
      log.stopped = log.stoppedAt = "";
      part = null;
      ended = false;
    } else if ((m = /^Part: (.*?)\s\s\((.*)\)$/.exec(s))) {
      part = { name: m[1]!, part_no: m[2]!, matnr: "", searches: [], steps: {}, po: null, done: false };
      po = { en: "", de: "" };
      log.parts.push(part);
    } else if ((m = /^(?:STOP|Stopped): (.*)$/.exec(s))) log.stopped = short(m[1]!);
    else if ((m = /^Whole run: ([\d.]+) s/.exec(s))) {
      log.seconds = (log.seconds ?? 0) + Number(m[1]);
      ended = true;
    } else if (!part) continue;
    else if ((m = /^searched '(.*)': (\d+) hit/.exec(s))) {
      const [, what, hits] = m;
      if (!part.searches.some(([t, n]) => t === what && n === Number(hits)))
        part.searches.push([what!, Number(hits)]);
    } else if ((m = /^material (\d+) created/.exec(s)) || (m = /^created earlier as (\d+)/.exec(s)))
      part.matnr = m[1]!;
    else if ((m = /^PO text (EN|DE) written: (.*)$/.exec(s))) po[m[1] === "EN" ? "en" : "de"] = m[2]!;
    else if ((m = /^PO text EN in SAP: OK \((.*)\)$/.exec(s))) part.po = poFinding(m[1]!, po.en, po.de);
    else if ((m = /^time: [\d.]+ s \((.*)\)$/.exec(s))) {
      part.done = true;
      for (const step of m[1]!.matchAll(/([^,]+?) ([\d.]+) s/g))
        part.steps[step[1]!.trim()] = Number(step[2]);
    }
  }
  if (!ended && !log.stopped) log.stopped = "?";
  const last = log.parts.at(-1);
  if (log.stopped && last && !last.done) log.stoppedAt = last.name;
  return log;
}

/** Kept with the run (handovers.log_info). */
export interface LogInfo {
  seconds: number | null;
  stopped: string;
  stoppedAt: string;
  /** per part id: searches and seconds per step */
  parts: Record<string, { searches: [string, number][]; steps: Record<string, number> }>;
}

/** A SharePoint text field holds about 63,000 characters. */
const MAX_INFO = 60_000;

export function logInfo(log: SapLog, idOf: (p: LogPart) => string | undefined): LogInfo {
  const info: LogInfo = {
    seconds: log.seconds,
    stopped: log.stopped,
    stoppedAt: log.stoppedAt,
    parts: {},
  };
  for (const p of log.parts) {
    const id = idOf(p);
    if (!id) continue;
    // a part finished in a second run: its duplicate search is in the first one
    const before = info.parts[id];
    info.parts[id] = {
      searches: (p.searches.length ? p.searches : (before?.searches ?? [])).slice(0, 12),
      steps: { ...before?.steps, ...p.steps },
    };
  }
  if (JSON.stringify(info).length > MAX_INFO)
    for (const p of Object.values(info.parts)) p.searches = p.searches.filter(([, n]) => n);
  return info;
}
