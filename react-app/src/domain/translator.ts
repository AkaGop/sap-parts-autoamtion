/**
 * German and English description suggestions (M3.3).
 *
 * EN -> DE: port of the Python de_translator glossary part (learned pairs, then glossary phrases, codes kept,
 * position words at the end, nouns joined with "-", capitals kept, shortened to 40). Parity:
 * tests/parity/translator.parity.test.ts. The optional local AI of the Python tool is not ported (decision 55).
 *
 * DE -> EN (decision 38): the same glossary reversed, for German supplier texts. App only, no Python original.
 * Every suggestion is only a proposal - a person confirms it.
 */

export const MAX_LEN = 40;

export const POSITION_WORDS: Record<string, string> = {
  left: "links",
  right: "rechts",
  upper: "oben",
  lower: "unten",
  top: "oben",
  bottom: "unten",
  front: "vorne",
  rear: "hinten",
  inner: "innen",
  outer: "außen",
  inside: "innen",
  outside: "außen",
};
/** German position word -> English (first English word wins: oben -> upper, unten -> lower, ...). */
const POSITION_DE: Record<string, string> = {};
for (const [en, de] of Object.entries(POSITION_WORDS)) POSITION_DE[de] ??= en;

export const ABBREVIATIONS = new Set(
  (
    "EPDM PVC PVDF PP PE HDPE PTFE FKM FPM NBR VITON POM PEEK PA PU PUR SUS VA DG ID AD OD BAR MM CPL RFID LED " +
    "USB PLC SPS HMI DC AC UV IR CCD PCB SMD IC"
  ).split(" "),
);

const chars = (s: string) => [...s];
const isAlpha = (c: string) => /\p{L}/u.test(c);
const isUpperChar = (c: string) => c !== c.toLowerCase() && c === c.toUpperCase();
/** Python str.isupper(): at least one cased character and no lower-case one. */
function pyIsUpper(s: string): boolean {
  let cased = false;
  for (const c of s) {
    if (c !== c.toUpperCase()) return false;
    if (c !== c.toLowerCase()) cased = true;
  }
  return cased;
}
/** Python str.strip(chars) */
function stripChars(s: string, set: string): string {
  let a = 0;
  let b = s.length;
  while (a < b && set.includes(s[a]!)) a++;
  while (b > a && set.includes(s[b - 1]!)) b--;
  return s.slice(a, b);
}
const PUNCT = ",;:()";

/** Tokens that must stay unchanged: numbers, part numbers, units, short abbreviations. */
export function isCode(tok: string): boolean {
  const t = tok.trim();
  if (!t) return true;
  if (/\d/.test(t)) return true;
  if (/^[^A-Za-zÄÖÜäöüß]+$/.test(t)) return true;
  if (pyIsUpper(t) && chars(t).length <= 3) return true;
  if (ABBREVIATIONS.has(stripChars(t.toUpperCase(), PUNCT))) return true;
  const parts = t.split(/[-/]/).filter(Boolean);
  return parts.length > 1 && parts.every(isCode);
}

export type TranslationSource = "none" | "learned" | "glossary" | "glossary+partial";
export interface Translation {
  text: string;
  source: TranslationSource;
  note: string;
  unknown: string[];
}

export interface GlossaryRow {
  en: string;
  de: string;
  source?: string | null;
}

const learnedKey = (s: string) => String(s).trim().replace(/\s+/g, " ").toUpperCase();
const kindOf = (german: string) =>
  german && isUpperChar(german[0]!) && !german.includes(".") && !german.includes(" ") ? "noun" : "other";

export class Translator {
  /** english (lower case) -> German */
  readonly glossary = new Map<string, string>();
  /** EN key (upper case) -> confirmed German */
  readonly learned = new Map<string, string>();
  /** german (lower case) -> English, for DE -> EN */
  readonly reverse = new Map<string, string>();
  /** German key (upper case) -> confirmed English */
  readonly learnedReverse = new Map<string, string>();

  constructor(rows: readonly GlossaryRow[]) {
    for (const r of rows) {
      const en = String(r.en ?? "").trim();
      const de = String(r.de ?? "").trim();
      if (!en || !de) continue;
      if (r.source === "learned") {
        this.learned.set(learnedKey(en), de);
        this.learnedReverse.set(learnedKey(de), en);
      } else this.glossary.set(en.toLowerCase(), de);
    }
    // reverse: for one German word the English term without abbreviation dot wins, then the one with the
    // fewest words, then A-Z (decision 55): Temperaturfühler -> "temperature probe", not "temp.probe"
    const rank = (en: string): [number, number, string] => [
      en.includes(".") ? 1 : 0,
      en.split(" ").length,
      en,
    ];
    const better = (a: string, b: string) => {
      const [x, y] = [rank(a), rank(b)];
      return x[0] - y[0] || x[1] - y[1] || (x[2] < y[2] ? -1 : x[2] > y[2] ? 1 : 0);
    };
    const best = new Map<string, string>();
    for (const [en, de] of this.glossary) {
      const k = de.toLowerCase();
      const cur = best.get(k);
      if (!cur || better(en, cur) < 0) best.set(k, en);
    }
    for (const [k, v] of best) this.reverse.set(k, v);
  }

  // ------------------------------------------------------------------ EN -> DE (Python port)
  translate(input: string): Translation {
    const en = (input ?? "").trim();
    if (!en) return { text: "", source: "none", note: "no English description", unknown: [] };
    const hit = this.learned.get(learnedKey(en));
    if (hit) return { text: hit, source: "learned", note: "same text was confirmed before", unknown: [] };
    const { text, unknown } = this.glossaryText(en);
    if (!unknown.length) return finish({ text, source: "glossary", note: "", unknown: [] }, en);
    return finish(
      { text, source: "glossary+partial", note: `not translated: ${unknown.join(", ")}`, unknown },
      en,
    );
  }

  private glossaryText(en: string): { text: string; unknown: string[] } {
    const g = this.glossary;
    const out: string[] = [];
    const unknown: string[] = [];
    for (const part of en.split(/(\/)/)) {
      if (part === "/" || !part.trim()) {
        out.push(part);
        continue;
      }
      const words = part.split(/\s+/).filter(Boolean);
      const res: string[] = [];
      const kinds: string[] = [];
      const tail: string[] = [];
      let i = 0;
      while (i < words.length) {
        let done = false;
        for (let n = Math.min(4, words.length - i); n > 0; n--) {
          const phrase = words
            .slice(i, i + n)
            .join(" ")
            .toLowerCase();
          const core = stripChars(phrase, PUNCT);
          if (g.has(core)) {
            res.push(g.get(core)!);
            kinds.push(kindOf(g.get(core)!));
            i += n;
            done = true;
            break;
          }
          if (n === 1 && core.endsWith("s") && g.has(core.slice(0, -1))) {
            const de = g.get(core.slice(0, -1))!;
            res.push(de);
            kinds.push(kindOf(de));
            i += 1;
            done = true;
            break;
          }
        }
        if (done) continue;
        const w = words[i]!;
        const lw = stripChars(w.toLowerCase(), PUNCT);
        if (lw in POSITION_WORDS) tail.push(POSITION_WORDS[lw]!);
        else if (isCode(w)) {
          res.push(w);
          kinds.push("code");
        } else if (
          w.includes("-") &&
          w
            .split("-")
            .filter(Boolean)
            .every((p) => isCode(p) || g.has(p.toLowerCase()))
        ) {
          res.push(
            w
              .split("-")
              .map((p) => (isCode(p) ? p : g.get(p.toLowerCase())!))
              .join("-"),
          );
          kinds.push("other");
        } else {
          res.push(w);
          kinds.push("other");
          unknown.push(w);
        }
        i += 1;
      }
      out.push(joinNouns(res, kinds).concat(tail).join(" "));
    }
    return { text: out.join(""), unknown };
  }

  // ------------------------------------------------------------------ DE -> EN (glossary reversed)
  /** English suggestion for a German (supplier) text. */
  toEnglish(input: string): Translation {
    const de = (input ?? "").trim();
    if (!de) return { text: "", source: "none", note: "no German description", unknown: [] };
    const hit = this.learnedReverse.get(learnedKey(de));
    if (hit) return { text: hit, source: "learned", note: "same text was confirmed before", unknown: [] };
    const rv = this.reverse;
    const unknown: string[] = [];
    const out: string[] = [];
    for (const part of de.split(/(\/)/)) {
      if (part === "/" || !part.trim()) {
        out.push(part);
        continue;
      }
      const words = part.split(/\s+/).filter(Boolean);
      const head: string[] = [];
      const res: string[] = [];
      let i = 0;
      while (i < words.length) {
        let done = false;
        for (let n = Math.min(4, words.length - i); n > 1; n--) {
          const core = stripChars(
            words
              .slice(i, i + n)
              .join(" ")
              .toLowerCase(),
            PUNCT,
          );
          if (rv.has(core)) {
            res.push(rv.get(core)!);
            i += n;
            done = true;
            break;
          }
        }
        if (done) continue;
        const w = words[i]!;
        const lw = stripChars(w.toLowerCase(), PUNCT);
        if (lw in POSITION_DE) head.push(POSITION_DE[lw]!);
        else {
          const en = this.wordToEnglish(w);
          if (en === null) {
            res.push(w);
            unknown.push(w);
          } else res.push(en);
        }
        i++;
      }
      out.push([...head, ...res].join(" "));
    }
    let text = out.join("").replace(/\s+/g, " ").trim();
    const letters = chars(text).filter(isAlpha);
    const srcLetters = chars(de.replace(/\d+[xX]\d+/g, "")).filter(isAlpha);
    if (srcLetters.length && srcLetters.filter(isUpperChar).length / srcLetters.length >= 0.8)
      text = text.toUpperCase();
    else if (letters.length && !unknown.includes(text.split(" ")[0] ?? ""))
      text = text.replace(/^\p{Ll}/u, (c) => c.toUpperCase());
    const t: Translation = unknown.length
      ? { text, source: "glossary+partial", note: `not translated: ${unknown.join(", ")}`, unknown }
      : { text, source: "glossary", note: "", unknown: [] };
    if (chars(t.text).length > MAX_LEN)
      t.note =
        (t.note ? t.note + "; " : "") + `TOO LONG (${chars(t.text).length} > ${MAX_LEN}) - please shorten`;
    return t;
  }

  /** One German word: code, known word, plural, hyphen compound, or a two-part compound (Lüftergehäuse). */
  private wordToEnglish(w: string): string | null {
    const rv = this.reverse;
    const core = stripChars(w.toLowerCase(), PUNCT);
    if (isCode(w) && !rv.has(core)) return w;
    if (rv.has(core)) return keepPunct(w, rv.get(core)!);
    for (const end of ["en", "n", "e", "s", "er"])
      if (core.endsWith(end) && rv.has(core.slice(0, -end.length)))
        return keepPunct(w, rv.get(core.slice(0, -end.length))!);
    if (core.includes("-")) {
      const parts = core.split("-").filter(Boolean);
      const en = parts.map((p) => (isCode(p) ? p : (rv.get(p) ?? this.compound(p))));
      if (en.every((x) => x !== null)) return keepPunct(w, en.join(" "));
    }
    const c = this.compound(core);
    return c === null ? null : keepPunct(w, c);
  }

  /** "lüftergehäuse" -> "fan housing": two known parts, optional linking s / n / en. */
  private compound(word: string): string | null {
    const rv = this.reverse;
    for (let cut = word.length - 3; cut >= 3; cut--) {
      const tail = rv.get(word.slice(cut));
      if (!tail) continue;
      const head = word.slice(0, cut);
      for (const h of [head, head.replace(/(s|n|en|e)$/, "")])
        if (h.length >= 3 && rv.has(h)) return `${rv.get(h)} ${tail}`;
    }
    return null;
  }
}

/** Keep leading/trailing punctuation of the source word: "Ventil," -> "valve,". */
function keepPunct(src: string, en: string): string {
  const lead = /^[,;:()]*/.exec(src)![0];
  const trail = /[,;:()]*$/.exec(src)![0];
  return lead + en + trail;
}

/** "Pad" + "Abdeckung" -> "Pad-Abdeckung" (two German nouns in a row). */
function joinNouns(res: string[], kinds: string[]): string[] {
  const joined: string[] = [];
  res.forEach((word, i) => {
    if (kinds[i] === "noun" && i > 0 && kinds[i - 1] === "noun" && joined.length)
      joined[joined.length - 1] = joined[joined.length - 1] + "-" + word;
    else joined.push(word);
  });
  return joined;
}

/** Python _finish: capitals like the source, single spaces, shorten to 40 when possible. */
function finish(t: Translation, en: string): Translation {
  const letters = chars(en.replace(/\d+[xX]\d+/g, "")).filter(isAlpha);
  if (letters.length && letters.filter(isUpperChar).length / letters.length >= 0.8)
    t.text = t.text.replace(/(?<![\p{L}\p{N}_.])\p{L}+(?![\p{L}\p{N}_])/gu, (m) => m.toUpperCase());
  t.text = t.text.replace(/\s+/g, " ").trim();
  if (chars(t.text).length > MAX_LEN) {
    const short = shorten(t.text);
    if (chars(short).length <= MAX_LEN) t.text = short;
    const n = chars(t.text).length;
    t.note =
      (t.note ? t.note + "; " : "") +
      (n <= MAX_LEN ? `shortened to ${n} characters` : `TOO LONG (${n} > ${MAX_LEN}) - please shorten`);
  }
  return t;
}

const ABBREV: [string, string][] = [
  ["Temperatur", "Temp."],
  ["TEMPERATUR", "TEMP."],
  ["Edelstahl", "VA"],
  ["EDELSTAHL", "VA"],
  ["komplett", "kpl."],
  ["KOMPLETT", "KPL."],
  ["Schutz", "Sch."],
  [" und ", " u. "],
  [" UND ", " U. "],
];
function shorten(text: string): string {
  for (const [a, b] of ABBREV) {
    if (chars(text).length <= MAX_LEN) break;
    text = text.split(a).join(b);
  }
  return text;
}
