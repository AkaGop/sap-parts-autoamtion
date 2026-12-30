/** The record of missing parts (decision 130): the rules, the figures, and saving on both storages. */
import { describe, expect, it } from "vitest";
import {
  again,
  hoursLost,
  hoursOf,
  lastStop,
  openFields,
  perMachine,
  perReason,
  type MissingDraft,
  type MissingPart,
} from "../../src/domain/missing-part";
import type { Permission } from "../../src/domain/permissions";
import { SCHEMA } from "../../src/domain/schema";
import { ConflictError } from "../../src/repositories/errors";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { MemoryListClient } from "../../src/repositories/sharepoint/list-client";
import { missingParts, removeMissing, saveMissing } from "../../src/services/missing-part-service";
import { createLocalDataService, createSharePointDataService } from "../../src/services/service-factory";
import { loadStatData } from "../../src/services/stats-service";

const today = "2026-12-29";
const draft = (more: Partial<MissingDraft> = {}): MissingDraft => ({
  day: "2026-12-20",
  name: "Roller",
  part: null,
  machine: "Stepan",
  hours: "2,5",
  reason: "empty",
  solved: null,
  ...more,
});
const item = (more: Partial<MissingPart>): MissingPart => ({
  day: "2026-12-01",
  name: "Roller",
  part: null,
  machine: "Stepan",
  hours: 1,
  reason: "empty",
  solved: null,
  ...more,
});

describe("the rules", () => {
  it("hours with a comma or a point; nothing else", () => {
    expect(["2,5", " 3 ", "0", "1.25", "", "-1", "two", "1,2,3"].map(hoursOf)).toEqual([
      2.5,
      3,
      0,
      1.25,
      null,
      null,
      null,
      null,
    ]);
  });

  it("open answers are named; a day in the future cannot be right", () => {
    expect(openFields(draft(), today)).toEqual([]);
    expect(openFields(draft({ day: today }), today)).toEqual([]);
    expect(openFields(draft({ day: "2026-12-30" }), today)).toEqual(["day"]);
    expect(openFields(draft({ day: "", name: " ", machine: "", hours: "x", reason: null }), today)).toEqual([
      "day",
      "name",
      "machine",
      "hours",
      "reason",
    ]);
  });
});

describe("the figures", () => {
  const cases = [
    item({ day: "2026-12-10", hours: 4 }),
    item({ day: "2026-11-01", hours: 1.5, machine: " stepan ", name: "roller" }),
    item({ day: "2026-12-20", hours: 0, machine: "Hakuto", name: "Seal", part: "ML-1", reason: "late" }),
    item({ day: "2026-10-01", hours: 3, machine: "Hakuto", name: "Seal ring", part: "ML-1", reason: "lost" }),
    item({ day: "2026-09-01", hours: 0, machine: "Schmid", name: "Belt", reason: "late" }),
  ];

  it("hours per machine, reasons, and what was missing again", () => {
    expect(hoursLost(cases)).toBe(8.5);
    expect(perMachine(cases).map((m) => [m.name, m.hours, m.count])).toEqual([
      ["Stepan", 5.5, 2],
      ["Hakuto", 3, 2],
      ["Schmid", 0, 1],
    ]);
    expect(perReason(cases).map((r) => [r.key, r.count])).toEqual([
      ["empty", 2],
      ["late", 2],
      ["lost", 1],
    ]);
    // the same part: by its place in the list, else by its name
    expect(again(cases).map((g) => [g.name, g.count])).toEqual([
      ["Roller", 2],
      ["Seal", 2],
    ]);
  });

  it("days since a machine stood: a case without a stop does not count", () => {
    expect(lastStop(cases, today)).toEqual({ days: 19, case: cases[0] });
    expect(lastStop([cases[2]!], today)).toBeNull();
    expect(lastStop([], today)).toBeNull();
  });
});

let rights: (p: Permission) => boolean = () => true;
const ctx = {
  now: () => new Date("2026-12-29T10:00:00Z"),
  user: () => "k@x.invalid",
  can: (p: Permission) => rights(p),
};

describe.each([
  ["local", () => createLocalDataService(new MemoryDriver(), ctx)],
  ["SharePoint", () => createSharePointDataService(new MemoryListClient(), ctx)],
])("saving, %s", (_, make) => {
  const start = () => {
    rights = () => true;
    return make();
  };

  it("cases are kept, newest first, changed and deleted", async () => {
    const ds = start();
    await saveMissing(ds, draft({ day: "2026-11-01", solved: " Borrowed one " }), null, today);
    await saveMissing(ds, draft({ name: " Seal ", part: "ML-1" }), null, today);
    const [seal, roller] = (await loadStatData(ds)).missing;
    expect(seal).toMatchObject({ name: "Seal", part: "ML-1", hours: 2.5, reason: "empty", solved: null });
    expect(roller).toMatchObject({ day: "2026-11-01", solved: "Borrowed one" });
    await saveMissing(ds, { ...draft(), hours: "0" }, seal!, today);
    // somebody still looks at the old one
    await expect(saveMissing(ds, draft(), seal!, today)).rejects.toThrow(ConflictError);
    await expect(removeMissing(ds, seal!)).rejects.toThrow(ConflictError);
    const now = await missingParts(ds);
    expect(now[0]).toMatchObject({ name: "Roller", hours: 0 });
    await removeMissing(ds, now[0]!);
    expect(await missingParts(ds)).toHaveLength(1);
  });

  it("open answers and a missing right save nothing", async () => {
    const ds = start();
    await expect(saveMissing(ds, draft({ reason: null }), null, today)).rejects.toMatchObject({
      issues: [{ field: "reason" }],
    });
    await saveMissing(ds, draft(), null, today);
    const [one] = await missingParts(ds);
    rights = (p) => p !== "parts.create";
    await expect(saveMissing(ds, draft(), null, today)).rejects.toThrow(/do not have the right/);
    await expect(removeMissing(ds, one!)).rejects.toThrow(/do not have the right/);
    expect(await missingParts(ds)).toHaveLength(1);
  });
});

it("the dashboard works before the SharePoint list is made", async () => {
  rights = () => true;
  const client = new MemoryListClient();
  client.missing = new Set([SCHEMA.missingParts.list]);
  expect((await loadStatData(createSharePointDataService(client, ctx))).missing).toEqual([]);
});
