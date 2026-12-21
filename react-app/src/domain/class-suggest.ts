/**
 * Class suggestions (M9.12, decision 98), for the Excel to fill and the part page. Two sources, in this order:
 *  1. parts created in SAP with the app: the same or nearly the same description gets the same class again. So a class
 *     a person corrected is suggested the next time;
 *  2. the words of the description against the names of the classes. The word that says what the part is ("Resin
 *     WASHER") counts most, "Bush" finds BUSHING, and GEAR MOTOR is better than GEAR for a gear motor.
 * A suggestion is never the class of a part until a person takes it (Y in the Excel, a click in the app).
 */
import { CLASS_RE, ClassIndex } from "./part-checks";

export interface ClassTip {
  class_name: string;
  keyword: string;
  from: "part" | "words";
  /** good enough to stand in the Excel already; the others are only offered */
  sure: boolean;
}

export const tipText = (t: Pick<ClassTip, "class_name" | "keyword">) =>
  ClassIndex.pickText(t.class_name, t.keyword);

/** Words that say nothing about the kind of part. */
const STOP = new Set(
  (
    "AND THE OF IN ON TO AT AS BY OR NO NR QTY PCS PC SET KIT MM CM KG KW HZ VDC VAC AC UNCLASS OTHER SPECIAL " +
    "SPARE PART PARTS COMPLETE CPL ASSY ASSEMBLY TYPE TECHNOLOGY LEFT RIGHT UPPER LOWER TOP BOTTOM FRONT REAR"
  ).split(" "),
);
/** What follows only says what the part is for: "Seal for pump". */
const FOR = /[,;:(/]|\b(?:FOR|WITH|W|F)\b\.?/;

const one = (w: string) => (w.length > 4 && /[^SU]S$/.test(w) ? w.slice(0, -1) : w);
function words(text: string): string[] {
  return (
    text
      .toUpperCase()
      // O-RING, V-BELT, T-JOINT are one word
      .replace(/\b([A-Z])-([A-Z]{3,})/g, "$1$2")
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => /^\p{L}{2,}$/u.test(w) && !STOP.has(w))
      .map(one)
  );
}

/** 1 = same word, less for BUSH / BUSHING, 0 = another word. */
function alike(a: string, b: string): number {
  if (a === b) return 1;
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  if (s.length >= 4 && l.startsWith(s) && l.length <= s.length + 4) return 0.8;
  return 0;
}

/** "Flow meter" is also FLOWMETER. */
const joined = (w: string[]) => w.slice(1).map((x, i) => w[i]! + x);

/** "ULTRASONIC SENSOR, SWITCH" is an ultrasonic switch, not every switch. */
function namesOf(text: string): string[][] {
  const names = text
    .split(/[,/;]/)
    .map(words)
    .filter((w) => w.length);
  const kind = names[0]?.slice(0, -1) ?? [];
  return names.map((n, i) => (i && n.length === 1 ? [...kind, ...n] : n));
}

interface Entry {
  class_name: string;
  keyword: string;
  /** the names of the class: "SLEEVE, BUSHING" has two */
  names: string[][];
  /** words in brackets: "CYLINDERS (PNEUMATICS)" */
  aside: string[];
  general: boolean;
  onlyParts: boolean;
}
interface Known {
  class_name: string;
  all: Set<string>;
  head: string;
}

/** What the text is about: the last word before "for", a comma or a bracket. */
function headOf(text: string): string {
  for (const piece of text.toUpperCase().split(FOR)) {
    const w = words(piece);
    if (w.length) return w[w.length - 1]!;
  }
  return "";
}

const HEAD = 10;
const NOT_HEAD = 6.5;
const SURE = 7;
/** how many classes the class field offers for a description */
const FITS = 8;

export class ClassSuggester {
  private readonly entries: Entry[];
  private readonly byCode = new Map<string, Entry>();
  private readonly known: Known[] = [];

  constructor(
    classes: readonly { class_name: string; keyword?: string | null; active?: boolean | null }[],
    parts: readonly {
      status?: string | null;
      desc_en?: string | null;
      class_name?: string | null;
      sap_matnr?: string | null;
      sap_created_at?: string | null;
    }[] = [],
  ) {
    this.entries = classes
      .filter((c) => c.active !== false && CLASS_RE.test(c.class_name) && c.keyword)
      .map((c) => {
        const keyword = String(c.keyword).trim();
        const up = keyword.toUpperCase();
        return {
          class_name: c.class_name.trim().toUpperCase(),
          keyword,
          names: namesOf(up.replace(/\(.*$/, "")),
          aside: words(/\((.*)$/.exec(up)?.[1] ?? ""),
          general: /OTHER|UNCLASS/.test(up),
          onlyParts: /\bPARTS|ACCESSOR/.test(up),
        };
      });
    for (const e of this.entries) this.byCode.set(e.class_name, e);
    // newest first, so a corrected class wins over the older one
    const created = parts
      .filter((p) => p.status === "created" && p.class_name && p.desc_en)
      .sort(
        (a, b) =>
          (b.sap_created_at ?? "").localeCompare(a.sap_created_at ?? "") ||
          Number(b.sap_matnr ?? 0) - Number(a.sap_matnr ?? 0),
      );
    for (const p of created) {
      const class_name = p.class_name!.trim().toUpperCase();
      const all = new Set(words(p.desc_en!));
      if (all.size && this.byCode.has(class_name))
        this.known.push({ class_name, all, head: headOf(p.desc_en!) });
    }
  }

  /** The best classes first. `other`: a second text (the German one, translated), used when the first says nothing. */
  suggest(text: string, other = "", max = 3): ClassTip[] {
    const first = this.forText(text, max);
    return first.length || !other.trim() ? first : this.forText(other, max);
  }

  get size() {
    return this.entries.length;
  }

  /**
   * The list of the class field. Nothing typed, or a class chosen already: the classes that fit the description.
   * Otherwise the classes with every typed word in the name or code, those that fit the description first.
   */
  find(
    typed: string,
    text: string,
    other = "",
    max = 30,
  ): { hits: Pick<ClassTip, "class_name" | "keyword">[]; total: number; byDescription: boolean } {
    const query = typed.trim().toUpperCase();
    if (!query || this.byCode.has(query)) {
      const hits = this.suggest(text, other, FITS);
      return { hits, total: hits.length, byDescription: true };
    }
    const asked = query.split(/[\s|,/]+/).filter(Boolean);
    const rank = new Map(this.suggest(text, other, FITS).map((x, i) => [x.class_name, i]));
    const rankOf = (e: Entry) => rank.get(e.class_name) ?? FITS;
    const starts = (e: Entry) => (e.keyword.toUpperCase().startsWith(asked[0]!) ? 0 : 1);
    const all = this.entries
      .filter((e) => asked.every((w) => `${e.keyword} ${e.class_name}`.toUpperCase().includes(w)))
      .sort((a, b) => rankOf(a) - rankOf(b) || starts(a) - starts(b) || a.keyword.localeCompare(b.keyword));
    return { hits: all.slice(0, max), total: all.length, byDescription: false };
  }

  private forText(text: string, max: number): ClassTip[] {
    const head = headOf(text);
    const all = [...new Set(words(text))];
    if (!head) return [];
    const out: ClassTip[] = [];
    const add = (class_name: string, from: ClassTip["from"], sure: boolean) => {
      if (out.length < max && !out.some((o) => o.class_name === class_name))
        out.push({ class_name, keyword: this.byCode.get(class_name)!.keyword, from, sure });
    };
    const same = (k: Known) => k.all.size === all.length && all.every((w) => k.all.has(w));
    const near = (k: Known) => {
      const n = all.filter((w) => k.all.has(w)).length;
      return k.head === head && n / Math.max(all.length, k.all.size) >= 0.5;
    };
    for (const k of this.known) if (same(k)) add(k.class_name, "part", true);
    for (const k of this.known) if (near(k)) add(k.class_name, "part", true);
    const scored = this.entries
      .map((e) => ({ e, n: this.score(e, all, head) }))
      .filter((x) => x.n > 2)
      .sort((a, b) => b.n - a.n || a.e.keyword.localeCompare(b.e.keyword));
    for (const { e, n } of scored) add(e.class_name, "words", n >= SURE);
    return out;
  }

  private score(e: Entry, text: string[], head: string): number {
    const pairs = joined(text);
    const all = [...text, ...pairs];
    const heads = [head, ...pairs.filter((p) => p.endsWith(head))];
    const best = (w: string) => Math.max(0, ...all.map((d) => alike(w, d)));
    let top = 0;
    for (const name of e.names) {
      const last = name[name.length - 1]!;
      const rest = name.slice(0, -1);
      const isHead = Math.max(...heads.map((h) => alike(last, h)));
      const base = isHead ? HEAD * isHead : NOT_HEAD * best(last);
      const extra = rest.reduce((n, w) => n + (best(w) ? 4 * best(w) : -5), 0);
      // "Inductive sensor" and INDUCTIVE PROXIMITY SWITCH: another noun, but the telling word is the same
      const telling = !base && rest.length && best(rest[0]!) === 1 ? 5 : 0;
      top = Math.max(top, base ? base + extra : telling);
    }
    if (!top) return 0;
    const aside = e.aside.reduce((n, w) => n + (best(w) ? 1 : -0.2), 0);
    return top + Math.max(-1, aside) + (e.general ? 0.5 : 0) - (e.onlyParts ? 1.5 : 0);
  }
}
