/**
 * Users and roles: create, change, rename, delete - checked by domain/access-rules.ts, audited by the DataService.
 * Every function reads the current lists first, so the lockout guard sees what is really stored.
 */
import { lockoutProblem, roleNameProblem, userProblems, usersWithRole } from "../domain/access-rules";
import {
  ADMIN_ROLE,
  ALL_PERMISSIONS,
  isAdminRole,
  isPermission,
  RETIRED_PERMISSIONS,
} from "../domain/permissions";
import type { Role, User } from "../domain/types";
import { ValidationError } from "../repositories/errors";
import { requireRight, type DataService } from "./data-service";

export interface UserInput {
  email: string;
  name: string;
  roles: string[];
  active: boolean;
}

async function lists(ds: DataService) {
  const [users, roles] = await Promise.all([ds.repo("users").all(), ds.repo("roles").all()]);
  return { users, roles };
}

function guard(
  before: { users: User[]; roles: Role[] },
  after: { users: User[]; roles: Role[] },
  field: string,
) {
  const p = lockoutProblem(before, after);
  if (p) throw new ValidationError("users", [{ field, message: p }]);
}

/** Create (no `existing`) or change a user. `existing` is the row the user edited (its version is checked). */
export async function saveUser(ds: DataService, input: UserInput, existing?: User): Promise<User> {
  requireRight(ds, "users.manage", "users");
  const before = await lists(ds);
  const clean: UserInput = {
    email: input.email.trim().toLowerCase(),
    name: input.name.trim(),
    roles: input.roles.map(
      (r) => before.roles.find((x) => x.name.toLowerCase() === r.toLowerCase())?.name ?? r,
    ),
    active: input.active,
  };
  const others = before.users.filter((u) => u.id !== existing?.id);
  const issues = userProblems(clean, others, before.roles);
  if (issues.length) throw new ValidationError("users", issues);
  if (!existing) return ds.repo("users").create(clean);
  const afterUsers = before.users.map((u) => (u.id === existing.id ? ({ ...u, ...clean } as User) : u));
  guard(before, { users: afterUsers, roles: before.roles }, "roles");
  return ds.repo("users").update(existing.id, clean, existing.version);
}

export async function createRole(ds: DataService, name: string, copyFrom?: string): Promise<Role> {
  requireRight(ds, "users.manage", "roles");
  const { roles } = await lists(ds);
  const p = roleNameProblem(name, roles);
  if (p) throw new ValidationError("roles", [{ field: "name", message: p }]);
  const source = roles.find((r) => r.name === copyFrom);
  return ds.repo("roles").create({
    name: name.trim(),
    permissions: (source && isAdminRole(source.name) ? ALL_PERMISSIONS : (source?.permissions ?? [])).filter(
      (p) => !RETIRED_PERMISSIONS.has(p),
    ),
  });
}

/** Save new permission sets for several roles at once (the rights matrix). */
export async function saveRolePermissions(
  ds: DataService,
  changes: { role: Role; permissions: string[] }[],
): Promise<void> {
  requireRight(ds, "users.manage", "roles");
  // rights from before M9.8 that no longer exist are dropped when a role is saved
  changes = changes.map((c) => ({
    ...c,
    permissions: (isAdminRole(c.role.name) ? ALL_PERMISSIONS : c.permissions).filter(
      (p) => !RETIRED_PERMISSIONS.has(p),
    ),
  }));
  const before = await lists(ds);
  const bad = changes.flatMap((c) => c.permissions.filter((p) => !isPermission(p)));
  if (bad.length)
    throw new ValidationError("roles", [
      { field: "permissions", message: `Unknown right: ${bad.join(", ")}` },
    ]);
  const afterRoles = before.roles.map((r) => {
    const c = changes.find((x) => x.role.id === r.id);
    return c ? { ...r, permissions: c.permissions } : r;
  });
  guard(before, { users: before.users, roles: afterRoles }, "permissions");
  for (const c of changes)
    await ds.repo("roles").update(c.role.id, { permissions: c.permissions }, c.role.version);
}

function keepAdmin(role: Role) {
  if (isAdminRole(role.name))
    throw new ValidationError("roles", [
      { field: "name", message: `The role “${ADMIN_ROLE}” always stays, with all rights.` },
    ]);
}

/** Rename a role and every user that has it (roles are stored by name). */
export async function renameRole(ds: DataService, role: Role, newName: string): Promise<void> {
  requireRight(ds, "users.manage", "roles");
  keepAdmin(role);
  const { users, roles } = await lists(ds);
  const p = roleNameProblem(
    newName,
    roles.filter((r) => r.id !== role.id),
  );
  if (p) throw new ValidationError("roles", [{ field: "name", message: p }]);
  const name = newName.trim();
  // both names while the role changes its own: whenever this stops, nobody is without the role, and it can be repeated
  const both: User[] = [];
  for (const u of usersWithRole(users, role.name) as User[])
    both.push(await ds.repo("users").update(u.id, { roles: [...new Set([...u.roles, name])] }, u.version));
  await ds.repo("roles").update(role.id, { name }, role.version);
  for (const u of both)
    await ds.repo("users").update(u.id, { roles: u.roles.filter((r) => r !== role.name) }, u.version);
}

export async function deleteRole(ds: DataService, role: Role): Promise<void> {
  requireRight(ds, "users.manage", "roles");
  keepAdmin(role);
  const { users } = await lists(ds);
  const holders = usersWithRole(users, role.name);
  if (holders.length)
    throw new ValidationError("roles", [
      {
        field: "name",
        message: `“${role.name}” is still given to ${holders.length} user(s): ${holders.map((u) => u.name).join(", ")}. Remove it from them first.`,
      },
    ]);
  await ds.repo("roles").remove(role.id, role.version);
}
