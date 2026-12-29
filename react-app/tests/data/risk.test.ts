/** Decisions about risk parts (decision 130): the rules, saving on both storages, and what they change in the figures. */
import { describe, expect, it } from "vitest";
import { isCovered, isRisk } from "../../src/domain/list-stats";
import { managementKpis } from "../../src/domain/management";
import type { Permission } from "../../src/domain/permissions";
import { cleanDecision, openAnswers, riskState, type RiskDecision } from "../../src/domain/risk-decision";
import { SCHEMA } from "../../src/domain/schema";
import { ConflictError } from "../../src/repositories/errors";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { MemoryListClient } from "../../src/repositories/sharepoint/list-client";
import { riskDecisions, saveDecision } from "../../src/services/risk-service";
import { createLocalDataService, createSharePointDataService } from "../../src/services/service-factory";
import { loadStatData } from "../../src/services/stats-service";

const decision = (more: Partial<RiskDecision> = {}): RiskDecision => ({
  stops: true,
  action: "stock",
  who: "Anna",
  until: "2026-12-31",
  done: false,
  note: null,
  ...more,
});

describe("the rules", () => {
  it("where a decision stands", () => {
    const state = (d: RiskDecision | null, today = "2026-12-29") => riskState(d, today);
    expect(state(null)).toBe("none");
    expect(state(decision({ action: null }))).toBe("none");
    expect(state(decision())).toBe("planned");
    expect(state(decision(), "2026-12-31")).toBe("planned");
    expect(state(decision(), "2027-01-01")).toBe("overdue");
    expect(state(decision({ done: true }), "2027-01-01")).toBe("closed");
    expect(state(decision({ stops: false, action: null }))).toBe("closed");
    // accepted is no solution: it stays open for management
    expect(state(decision({ action: "accept", done: true }))).toBe("accepted");
  });

  it("answers that do not fit are left out, open ones are named", () => {
    expect(cleanDecision(decision({ stops: false, note: " not used " }))).toEqual({
      stops: false,
      action: null,
      who: null,
      until: null,
      done: false,
      note: "not used",
    });
    expect(cleanDecision(decision({ action: "accept", done: true }))).toMatchObject({
      who: "Anna",
      until: null,
      done: false,
    });
    expect(openAnswers(decision())).toEqual([]);
    expect(openAnswers(decision({ stops: null }))).toEqual(["stops"]);
    expect(openAnswers(decision({ stops: false, who: null }))).toEqual([]);
    expect(openAnswers(decision({ action: null, who: " ", until: null }))).toEqual([
      "action",
      "who",
      "until",
    ]);
    expect(openAnswers(decision({ action: "accept", until: null }))).toEqual([]);
  });
});

let rights: (p: Permission) => boolean = () => true;
const ctx = {
  now: () => new Date("2026-12-29T10:00:00Z"),
  user: () => "k@x.invalid",
  can: (p: Permission) => rights(p),
};
const roller = {
  supplier_description: "Roller",
  price: 100,
  currency: "EUR",
  quantity: 1,
  moq: 2,
  lead_time: "165",
  machine_manufacturer: "Works",
};

describe.each([
  ["local", () => createLocalDataService(new MemoryDriver(), ctx)],
  ["SharePoint", () => createSharePointDataService(new MemoryListClient(), ctx)],
])("saving, %s", (_, make) => {
  const start = async () => {
    rights = () => true;
    const ds = make();
    const { id } = await ds.repo("masterList").create(roller);
    const part = async () => (await loadStatData(ds)).list.parts[0]!;
    return { ds, id, part };
  };

  it("a decision is kept; done covers the part, accepted does not", async () => {
    const { ds, id, part } = await start();
    const target = { id, name: "Roller" };
    expect((await part()).decision).toBeNull();
    await saveDecision(ds, target, decision(), null);
    let p = await part();
    expect(p.decision).toMatchObject({ action: "stock", who: "Anna", until: "2026-12-31", stops: true });
    expect([isRisk(p), managementKpis([p])]).toEqual([
      true,
      { covered: 0, wait: 165, close: 200, quick: null },
    ]);

    await saveDecision(ds, target, decision({ done: true }), p.decision);
    p = await part();
    expect([isCovered(p), isRisk(p), managementKpis([p])]).toEqual([
      true,
      false,
      { covered: 100, wait: 0, close: 0, quick: null },
    ]);

    await saveDecision(ds, target, decision({ action: "accept" }), p.decision);
    p = await part();
    expect([isCovered(p), p.decision!.until, p.decision!.done]).toEqual([false, null, false]);
    expect((await riskDecisions(ds)).size).toBe(1);
  });

  it("two people decide at the same time: the second one is told, nothing is overwritten", async () => {
    const { ds, id, part } = await start();
    const target = { id, name: "Roller" };
    await saveDecision(ds, target, decision(), null);
    await expect(saveDecision(ds, target, decision({ who: "Ben" }), null)).rejects.toThrow(ConflictError);
    const seen = (await part()).decision;
    await saveDecision(ds, target, decision({ who: "Ben" }), seen);
    await expect(saveDecision(ds, target, decision({ who: "Cid" }), seen)).rejects.toThrow(ConflictError);
    expect((await part()).decision!.who).toBe("Ben");
  });

  it("open answers and a missing right save nothing", async () => {
    const { ds, id } = await start();
    const target = { id, name: "Roller" };
    await expect(saveDecision(ds, target, decision({ who: null }), null)).rejects.toMatchObject({
      issues: [{ field: "who" }],
    });
    rights = (p) => p !== "risks.decide";
    await expect(saveDecision(ds, target, decision(), null)).rejects.toThrow(/do not have the right/);
    expect((await riskDecisions(ds)).size).toBe(0);
  });
});

it("the dashboard works before the SharePoint list is made", async () => {
  rights = () => true;
  const client = new MemoryListClient();
  client.missing = new Set([SCHEMA.riskDecisions.list]);
  const ds = createSharePointDataService(client, ctx);
  await ds.repo("masterList").create(roller);
  expect((await loadStatData(ds)).list.parts[0]!.decision).toBeNull();
});
