/** M7.4: start data on an empty SharePoint site - reference data and roles, no demo parts or test users. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { resolveAccess } from "../../src/identity/access";
import { MemoryListClient } from "../../src/repositories/sharepoint/list-client";
import { loadStartData, startDataBlockers, startDataPlan } from "../../src/seed/start-data";
import type { SeedFile } from "../../src/seed/seed-format";
import { createSharePointDataService } from "../../src/services/service-factory";

const root = resolve(import.meta.dirname, "../..");
const seed = () => JSON.parse(readFileSync(resolve(root, "public/seed/seed.json"), "utf8")) as SeedFile;
const ctx = { now: () => new Date("2026-12-03T11:00:00Z"), user: () => "kelly@ats.net" };
const kelly = { name: "Kelly Admin", email: "kelly@ats.net" };

describe("start data", () => {
  it("plans every seed list except demo parts and test users", () => {
    const plan = startDataPlan(seed());
    expect(plan.parts).toBeUndefined();
    expect(plan.users).toBeUndefined();
    expect(plan).toMatchObject({ suppliers: 3552, classes: 289, roles: 4, sapProfiles: 1 });
  });

  it("loads into empty SharePoint lists; the person loading it is the first admin", async () => {
    const client = new MemoryListClient();
    const ds = createSharePointDataService(client, ctx);
    const seen: string[] = [];
    const n = await loadStartData(ds, seed(), kelly, (e) => seen.push(e));
    expect(seen[0]).toBe("roles");
    expect(seen.at(-1)).toBe("users");
    expect(await client.read("SAP_Parts")).toHaveLength(0);
    expect(await client.read("SAP_Suppliers")).toHaveLength(3552);
    const users = await ds.repo("users").all();
    expect(users.map((u) => [u.email, u.roles])).toEqual([["kelly@ats.net", ["Admin"]]]);
    expect(n).toBe(Object.values(startDataPlan(seed())).reduce((a, b) => a + b!, 0) + 1);
    // first-time setup is over: Kelly is admin, an unknown person has no rights
    const roles = await ds.repo("roles").all();
    const a = resolveAccess({ ...kelly, source: "power-apps" }, users, roles);
    expect(a.firstTimeSetup).toBe(false);
    expect(a.permissions.has("users.manage")).toBe(true);
    const other = resolveAccess({ name: "X", email: "x@ats.net", source: "power-apps" }, users, roles);
    expect(other.permissions.size).toBe(0);
    expect((await ds.repo("audit").all()).some((l) => l.summary?.startsWith("Start data loaded"))).toBe(true);
  });

  it("is refused when the site already has data (then: restore a backup)", async () => {
    const ds = createSharePointDataService(new MemoryListClient(), ctx);
    await ds.repo("classes").create({ class_name: "ECL_B_1", keyword: "MOTOR", active: true } as never);
    expect(await startDataBlockers(ds)).toEqual(["classes"]);
    await expect(loadStartData(ds, seed(), kelly)).rejects.toThrow(/already have rows: classes/);
    expect(await ds.repo("suppliers").count()).toBe(0);
  });

  it("needs the e-mail of the person and an Admin role in the data", async () => {
    const ds = createSharePointDataService(new MemoryListClient(), ctx);
    await expect(loadStartData(ds, seed(), { name: "X", email: " " })).rejects.toThrow(/e-mail/);
    const s = seed();
    s.entities.roles = s.entities.roles!.filter((r) => r.name !== "Admin");
    await expect(loadStartData(ds, s, kelly)).rejects.toThrow(/no role "Admin"/);
  });
});
