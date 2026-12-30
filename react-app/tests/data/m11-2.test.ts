/** M11.2: nothing is written without a right, also when a page or a service forgets to ask. */
import { beforeEach, describe, expect, it } from "vitest";
import { ALL_PERMISSIONS, type Permission } from "../../src/domain/permissions";
import { ENTITY_NAMES, type EntityName } from "../../src/domain/schema";
import { WRITE_RIGHTS } from "../../src/domain/write-rights";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { ensureSeeded } from "../../src/seed/load-seed";
import { buildBackup, restoreBackup } from "../../src/services/backup-service";
import type { DataService } from "../../src/services/data-service";
import { applyImport, previewImport } from "../../src/services/import-service";
import { savePartForm } from "../../src/services/parts-service";
import { deleteRef, saveRef } from "../../src/services/reference-service";
import { loadProfile, saveProfile } from "../../src/services/sap-profile-service";
import { createLocalDataService } from "../../src/services/service-factory";
import { loadSettings, saveSetting } from "../../src/services/settings-service";
import {
  createRole,
  deleteRole,
  renameRole,
  saveRolePermissions,
  saveUser,
} from "../../src/services/users-service";
import { toForm } from "../../src/domain/part-form";
import { sampleSeed } from "../sample/sample-db";

let rights = new Set<Permission>();
let ds: DataService;
const NO_RIGHT = /do not have the right/;

beforeEach(async () => {
  rights = new Set(ALL_PERMISSIONS);
  ds = createLocalDataService(new MemoryDriver(), {
    now: () => new Date(2026, 11, 3, 12),
    user: () => "x@x.invalid",
    can: (p) => rights.has(p),
  });
  await ensureSeeded(ds, async () => sampleSeed());
});

describe("every list refuses a change without its right", () => {
  it.each(ENTITY_NAMES)("%s", async (entity: EntityName) => {
    const before = await ds.repo(entity).count();
    // everything but the rights of this list
    rights = new Set(ALL_PERMISSIONS.filter((p) => !WRITE_RIGHTS[entity].includes(p)));
    const repo = ds.repo(entity) as unknown as {
      create(x: object): Promise<unknown>;
      bulkCreate(x: object[]): Promise<unknown>;
      update(id: string, x: object, v: number): Promise<unknown>;
      remove(id: string, v: number): Promise<unknown>;
    };
    const refused =
      entity === "audit" || entity === "errors" ? /by the app only|cannot be changed/ : NO_RIGHT;
    await expect(repo.create({})).rejects.toThrow(refused);
    await expect(repo.bulkCreate([{}])).rejects.toThrow(refused);
    await expect(repo.update("x", {}, 1)).rejects.toThrow(refused);
    await expect(repo.remove("x", 1)).rejects.toThrow(refused);
    expect(await ds.repo(entity).count()).toBe(before);
  });
});

describe("services ask for the exact right of the step", () => {
  /** every right but this one */
  const without = (p: Permission) => (rights = new Set(ALL_PERMISSIONS.filter((x) => x !== p)));

  it("users and roles: users.manage", async () => {
    const user = (await ds.repo("users").all())[0]!;
    const role = (await ds.repo("roles").all({ name: "Requester" }))[0]!;
    without("users.manage");
    // a Requester making themselves Admin by calling the service
    await expect(saveUser(ds, { ...user, roles: ["Admin"] }, user)).rejects.toThrow(NO_RIGHT);
    await expect(createRole(ds, "New")).rejects.toThrow(NO_RIGHT);
    await expect(renameRole(ds, role, "New")).rejects.toThrow(NO_RIGHT);
    await expect(deleteRole(ds, role)).rejects.toThrow(NO_RIGHT);
    await expect(saveRolePermissions(ds, [{ role, permissions: ["users.manage"] }])).rejects.toThrow(
      NO_RIGHT,
    );
  });

  it("settings and SAP profile: settings.edit", async () => {
    const snap = await loadSettings(ds);
    const profile = (await loadProfile(ds))!;
    without("settings.edit");
    await expect(saveSetting(ds, "workflow.robot", true, snap)).rejects.toThrow(NO_RIGHT);
    await expect(saveProfile(ds, profile, {})).rejects.toThrow(NO_RIGHT);
  });

  it("reference data: ref.edit for a row, ref.import for a file", async () => {
    const row = (await ds.repo("exchangeRates").all())[0]!;
    const preview = await previewImport(ds, "exchangeRates", {
      name: "exchange_rates.txt",
      bytes: new TextEncoder().encode("USD=0.9\n"),
    });
    without("ref.edit");
    await expect(saveRef(ds, "exchangeRates", { rate_to_eur: 2 }, row)).rejects.toThrow(NO_RIGHT);
    await expect(deleteRef(ds, "exchangeRates", row)).rejects.toThrow(NO_RIGHT);
    without("ref.import");
    await expect(applyImport(ds, preview, { deleteMissing: true })).rejects.toThrow(NO_RIGHT);
  });

  it("the part form: parts.edit", async () => {
    const part = (await ds.repo("parts").all({ status: "to_fill" }))[0]!;
    without("parts.edit");
    await expect(savePartForm(ds, part, { ...toForm(part), desc_en: "Other" })).rejects.toThrow(NO_RIGHT);
  });

  it("restore replaces users too: settings.edit and users.manage", async () => {
    const backup = await buildBackup(ds, "x");
    without("users.manage");
    await expect(restoreBackup(ds, backup)).rejects.toThrow(NO_RIGHT);
    without("settings.edit");
    await expect(restoreBackup(ds, backup)).rejects.toThrow(NO_RIGHT);
    await expect(buildBackup(ds, "x")).rejects.toThrow(NO_RIGHT);
  });

  it("a backup that does not know the person who restores it cannot lock them out", async () => {
    const backup = await buildBackup(ds, "x");
    backup.entities.users = backup.entities.users!.filter((u) => u.email !== "new@x.invalid");
    await restoreBackup(ds, backup, { name: "New", email: "New@x.invalid" });
    const [me] = await ds.repo("users").all({ email: "New@x.invalid" });
    expect(me).toMatchObject({ active: true, roles: ["Admin"] });
    // the same backup again changes nothing about it
    await restoreBackup(ds, backup, { name: "New", email: "new@x.invalid" });
    expect(await ds.repo("users").count({ active: true, name: "New" })).toBe(1);
  });
});
