/** An unknown icon name shows a warning triangle (Icon.tsx): every name used in the app must exist. */
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { ICON_PATHS } from "../../src/ui/icon-paths";

it("every icon name used in the app exists", () => {
  const src = resolve(import.meta.dirname, "../../src");
  const used = new Set<string>();
  for (const f of readdirSync(src, { recursive: true }) as string[]) {
    if (!/\.tsx?$/.test(f)) continue;
    const text = readFileSync(resolve(src, f), "utf8");
    for (const m of text.matchAll(/<Icon name="([^"]+)"|\bicon(?:=|: )"([^"]+)"/g)) used.add(m[1] ?? m[2]!);
  }
  expect(used.size).toBeGreaterThan(10);
  expect([...used].filter((n) => !(n in ICON_PATHS))).toEqual([]);
});
