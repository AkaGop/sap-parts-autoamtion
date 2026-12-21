import { beforeEach, describe, expect, it } from "vitest";
import { SEED_ROLES } from "../../src/domain/permissions";
import { ConflictError, ValidationError } from "../../src/repositories/errors";
import { MemoryDriver } from "../../src/repositories/local/driver";
import type { DataService } from "../../src/services/data-service";
import { createLocalDataService } from "../../src/services/service-factory";
import {
  createRole,
  deleteRole,
  renameRole,
  saveRolePermissions,
  saveUser,
} from "../../src/services/users-service";

let ds: DataService;
const role = async (name: string) => (await ds.repo("roles").all({ name }))[0]!;
const user = async (email: string) => (await ds.repo("users").all({ email }))[0]!;

beforeEach(async () => {
  ds = createLocalDataService(new MemoryDriver(), { now: () => new Date(), user: () => "a@x.invalid" });
  await ds.repo("roles").bulkCreate(SEED_ROLES.map((r) => ({ ...r, field_groups: [] })));
  await ds.repo("users").bulkCreate([
    { email: "a@x.invalid", name: "Admin A", roles: ["Admin"], active: true },
    { email: "r@x.invalid", name: "Req R", roles: ["Requester"], active: true },
  ]);
});

describe("users service", () => {
  it("adds a user (email lower-cased, role name matched) and audits it", async () => {
    await saveUser(ds, { email: " New@X.invalid ", name: " New ", roles: ["key user"], active: true });
    const u = await user("new@x.invalid");
    expect(u).toMatchObject({ name: "New", roles: ["Key user"] });
    expect(await ds.repo("audit").count({ entity: "users", action: "create" })).toBe(1);
  });

  it("refuses a duplicate email and an unknown role", async () => {
    await expect(saveUser(ds, { email: "A@x.invalid", name: "X", roles: [], active: true })).rejects.toThrow(
      /already exists/,
    );
    await expect(
      saveUser(ds, { email: "z@x.invalid", name: "X", roles: ["Boss"], active: true }),
    ).rejects.toThrow(/Unknown role/);
  });

  it("refuses to deactivate or demote the last manager", async () => {
    const a = await user("a@x.invalid");
    await expect(saveUser(ds, { ...a, active: false }, a)).rejects.toBeInstanceOf(ValidationError);
    await expect(saveUser(ds, { ...a, roles: ["Requester"] }, a)).rejects.toThrow(/nobody/);
    const r = await user("r@x.invalid");
    await saveUser(ds, { ...r, roles: ["Admin"] }, r);
    await saveUser(ds, { ...a, active: false }, a); // fine now: R can manage users
    expect((await user("a@x.invalid")).active).toBe(false);
  });

  it("the role Admin keeps every right: none can be taken away, no rename, no delete", async () => {
    const admin = await role("Admin");
    await saveRolePermissions(ds, [{ role: admin, permissions: ["audit.view"] }]);
    const after = await role("Admin");
    expect(after.permissions).toEqual(expect.arrayContaining(["users.manage", "sap.create"]));
    await expect(renameRole(ds, after, "Boss")).rejects.toThrow(/always stays/);
    await expect(deleteRole(ds, after)).rejects.toThrow(/always stays/);
  });

  it("saves rights for several roles; stale versions conflict", async () => {
    const [kw, mgr] = [await role("Key user"), await role("Manager")];
    await saveRolePermissions(ds, [
      { role: kw, permissions: [...kw.permissions, "ref.import"] },
      { role: mgr, permissions: ["audit.view"] },
    ]);
    expect((await role("Key user")).permissions).toContain("ref.import");
    expect((await role("Manager")).permissions).toEqual(["audit.view"]);
    await expect(saveRolePermissions(ds, [{ role: mgr, permissions: [] }])).rejects.toBeInstanceOf(
      ConflictError,
    );
    await expect(
      saveRolePermissions(ds, [{ role: await role("Manager"), permissions: ["nope"] }]),
    ).rejects.toThrow(/Unknown right/);
  });

  it("creates a role copying rights; refuses duplicate names", async () => {
    const r = await createRole(ds, "Approver", "Manager");
    expect(r.permissions).toEqual((await role("Manager")).permissions);
    await expect(createRole(ds, "approver")).rejects.toThrow(/already exists/);
  });

  it("renaming a role renames it on its users", async () => {
    await renameRole(ds, await role("Requester"), "Engineer");
    expect((await user("r@x.invalid")).roles).toEqual(["Engineer"]);
    expect(await ds.repo("roles").count({ name: "Requester" })).toBe(0);
  });

  it("a role in use cannot be deleted; an unused one can", async () => {
    await expect(deleteRole(ds, await role("Requester"))).rejects.toThrow(/still given to 1 user/);
    await deleteRole(ds, await role("Manager"));
    expect(await ds.repo("roles").count({ name: "Manager" })).toBe(0);
  });
});
