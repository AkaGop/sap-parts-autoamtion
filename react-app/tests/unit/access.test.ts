import { ALL_PERMISSIONS, permissionsOf, SEED_ROLES } from "../../src/domain/permissions";
import type { Role, User } from "../../src/domain/types";
import { resolveAccess } from "../../src/identity/access";

const meta = { id: "x", created_at: "", created_by: "", modified_at: "", modified_by: "", version: 1 };
const roles: Role[] = SEED_ROLES.map((r, i) => ({
  ...meta,
  id: `r${i}`,
  name: r.name,
  permissions: [...r.permissions],
}));
const user = (email: string, r: string[], active = true): User => ({
  ...meta,
  id: email,
  email,
  name: email.split("@")[0]!,
  roles: r,
  active,
});
const users = [user("admin@x", ["Admin"]), user("req@x", ["Requester"]), user("old@x", ["Admin"], false)];

describe("permissions", () => {
  it("unions role permissions, case-insensitive role names, ignores unknown keys", () => {
    const p = permissionsOf(
      [...roles, { ...meta, name: "Odd", permissions: ["nope", "audit.view"] }],
      ["requester", "odd"],
    );
    expect([...p].sort()).toEqual([
      "audit.view",
      "parts.create",
      "parts.edit",
      "parts.submit",
      "quotes.upload",
    ]);
  });
  it("Admin has every permission", () => {
    expect(permissionsOf(roles, ["Admin"]).size).toBe(ALL_PERMISSIONS.length);
  });
});

describe("resolveAccess", () => {
  const pa = (email: string) => ({ name: email, email, source: "power-apps" as const });

  it("Power Apps: roles come from the matching active user row", () => {
    const a = resolveAccess(pa("REQ@x"), users, roles);
    expect(a.roles).toEqual(["Requester"]);
    expect(a.permissions.has("parts.create")).toBe(true);
    expect(a.permissions.has("settings.edit")).toBe(false);
  });
  it("Power Apps: unknown or inactive people get no rights", () => {
    expect(resolveAccess(pa("stranger@x"), users, roles).permissions.size).toBe(0);
    expect(resolveAccess(pa("old@x"), users, roles).permissions.size).toBe(0);
  });
  it("first-time setup: all rights only while there is no user at all", () => {
    const a = resolveAccess(pa("anyone@x"), [], []);
    expect(a.firstTimeSetup).toBe(true);
    expect(a.permissions.size).toBe(ALL_PERMISSIONS.length);
  });
  it("never opens again: no admin left, or the roles are missing", () => {
    for (const [u, r] of [
      [[user("req@x", ["Requester"])], roles],
      [[user("old@x", ["Admin"], false)], roles],
      [users, []],
    ] as const) {
      const a = resolveAccess(pa("anyone@x"), [...u], [...r]);
      expect(a.firstTimeSetup).toBe(false);
      expect(a.permissions.size).toBe(0);
    }
  });
  it("local mode: acts as the chosen test user, defaults to the signed-in local user", () => {
    const local = { name: "Local", email: "admin@x", source: "local" as const };
    expect(resolveAccess(local, users, roles).roles).toEqual(["Admin"]);
    const a = resolveAccess(local, users, roles, "req@x");
    expect(a).toMatchObject({ email: "req@x", roles: ["Requester"], actingAs: true });
    expect(resolveAccess(local, users, roles, "old@x").email).toBe("admin@x"); // inactive -> ignored
  });
});
