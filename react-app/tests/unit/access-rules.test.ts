import { describe, expect, it } from "vitest";
import {
  PERMISSION_AREAS,
  lockoutProblem,
  managers,
  roleNameProblem,
  userProblems,
  usersWithRole,
} from "../../src/domain/access-rules";
import { ALL_PERMISSIONS, SEED_ROLES, permissionsOf } from "../../src/domain/permissions";

const roles = SEED_ROLES.map((r) => ({ ...r, permissions: [...r.permissions] as string[] }));
const admin = { email: "a@x.invalid", name: "A", roles: ["Admin"], active: true };
const req = { email: "r@x.invalid", name: "R", roles: ["Requester"], active: true };

describe("access rules", () => {
  it("every permission is in exactly one matrix area", () => {
    const keys = PERMISSION_AREAS.flatMap((a) => a.keys);
    expect([...keys].sort()).toEqual([...ALL_PERMISSIONS].sort());
  });

  it.each(ALL_PERMISSIONS.map((p) => [p]))(
    "permission %s: given by a role that has it, not by others",
    (p) => {
      const rs = [
        { name: "With", permissions: [p] },
        { name: "Without", permissions: ALL_PERMISSIONS.filter((x) => x !== p) },
      ];
      expect(permissionsOf(rs, ["With"]).has(p)).toBe(true);
      expect(permissionsOf(rs, ["Without"]).has(p)).toBe(false);
      expect(permissionsOf(rs, ["with"]).has(p)).toBe(true); // role names ignore case
    },
  );

  it("managers = active users with an email whose roles give users.manage", () => {
    expect(managers([admin, req, { ...admin, email: "b@x.invalid", active: false }], roles)).toEqual([admin]);
  });

  it("lockout guard: the last manager cannot lose the right", () => {
    const before = { users: [admin, req], roles };
    expect(lockoutProblem(before, { users: [{ ...admin, active: false }, req], roles })).toMatch(/nobody/);
    expect(lockoutProblem(before, { users: [{ ...admin, roles: ["Requester"] }, req], roles })).toMatch(
      /nobody/,
    );
    // another role than Admin gives the right: it cannot be taken away either
    const boss = { name: "Boss", permissions: ["users.manage"] };
    const bossUser = { ...admin, roles: ["Boss"] };
    expect(
      lockoutProblem(
        { users: [bossUser], roles: [...roles, boss] },
        { users: [bossUser], roles: [...roles, { ...boss, permissions: [] }] },
      ),
    ).toMatch(/nobody/);
    expect(lockoutProblem(before, { users: [admin, { ...req, roles: ["Admin"] }], roles })).toBeNull();
  });

  it("lockout guard does not apply during first-time setup", () => {
    expect(lockoutProblem({ users: [req], roles }, { users: [], roles })).toBeNull();
  });

  it("user checks: name, email format, duplicate email (any case), unknown role", () => {
    expect(userProblems({ ...req, name: " " }, [], roles)[0]!.field).toBe("name");
    expect(userProblems({ ...req, email: "nope" }, [], roles)[0]!.field).toBe("email");
    expect(userProblems({ ...req, email: "A@X.invalid" }, [admin], roles)[0]!.message).toMatch(
      /already exists/,
    );
    expect(userProblems({ ...req, roles: ["Boss"] }, [], roles)[0]!.message).toMatch(/Unknown role: Boss/);
    expect(userProblems({ ...req, roles: ["requester"] }, [admin], roles)).toEqual([]);
  });

  it("role names: required, unique ignoring case, max 40", () => {
    expect(roleNameProblem("", roles)).toMatch(/Enter/);
    expect(roleNameProblem(" admin ", roles)).toMatch(/already exists/);
    expect(roleNameProblem("x".repeat(41), roles)).toMatch(/40/);
    expect(roleNameProblem("Approver", roles)).toBeNull();
  });

  it("usersWithRole ignores case", () => {
    expect(usersWithRole([admin, req], "admin")).toEqual([admin]);
  });
});
