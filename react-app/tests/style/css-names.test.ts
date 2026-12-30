/**
 * M9.6: a colour or size name (--x) that is used must exist. A missing one falls back silently: the grey outline of
 * the Excel steps came from var(--border, #888), a name the themes never had.
 */
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";

const src = resolve(import.meta.dirname, "../../src");
const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => /\.(css|tsx?)$/.test(f));
const text = files.map((f) => readFileSync(resolve(src, f), "utf8")).join("\n");

/** Optional values from the ABF styles: their fallback is the normal case. */
const OPTIONAL = new Set(["--bx", "--by", "--hg-fall", "--i", "--mono", "--toast-ms"]);

it("every css name used in a style exists", () => {
  const defined = new Set([...text.matchAll(/(--[\w-]+)["'\]]*\s*:/g)].map((m) => m[1]!));
  const used = new Set([...text.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]!));
  expect([...used].filter((n) => !defined.has(n) && !OPTIONAL.has(n))).toEqual([]);
});
