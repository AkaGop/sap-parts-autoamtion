/**
 * Rules for changing users and roles (M1.3). Pure functions; the users service applies them before saving.
 * - Lockout guard: once someone can manage users, a change must never leave nobody who can.
 * - Roles are referenced by name; a role still given to users cannot be deleted.
 */
import { PERMISSIONS, permissionsOf, type Permission } from "./permissions";

export interface RoleLike {
  name: string;
  permissions: string[];
}
export interface UserLike {
  email: string;
  name: string;
  roles: string[];
  active: boolean;
}

/** Areas for the rights matrix, in workflow order. Every permission is in exactly one (test enforces it). */
export const PERMISSION_AREAS: readonly { id: string; keys: readonly Permission[] }[] = [
  { id: "quotes", keys: ["quotes.upload"] },
  {
    id: "parts",
    keys: [
      "parts.create",
      "parts.edit",
      "parts.bulk_edit",
      "parts.submit",
      "parts.approve",
      "parts.send_back",
      "parts.cancel",
      "parts.admin_correct",
    ],
  },
  { id: "sap", keys: ["sap.create", "sap.export", "sap.import_results", "sap.enter_number"] },
  { id: "data", keys: ["masterlist.edit", "ref.edit", "ref.import"] },
  { id: "admin", keys: ["settings.edit", "users.manage", "audit.view"] },
];

export const permissionLabel = (p: Permission) => PERMISSIONS[p];

const norm = (s: string) => s.trim().toLowerCase();
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function managers(users: UserLike[], roles: RoleLike[]): UserLike[] {
  return users.filter((u) => u.active && u.email && permissionsOf(roles, u.roles).has("users.manage"));
}

/** Message when the change from (users, roles) to (users2, roles2) would lock everyone out, else null. */
export function lockoutProblem(
  before: { users: UserLike[]; roles: RoleLike[] },
  after: { users: UserLike[]; roles: RoleLike[] },
): string | null {
  if (managers(before.users, before.roles).length === 0) return null; // first-time setup: nothing to protect yet
  return managers(after.users, after.roles).length === 0
    ? "This would leave nobody who can manage users. Give “Manage users and roles” to another active user first."
    : null;
}

export function userProblems(
  u: UserLike,
  others: UserLike[],
  roles: RoleLike[],
): { field: string; message: string }[] {
  const out: { field: string; message: string }[] = [];
  if (!u.name.trim()) out.push({ field: "name", message: "Enter a name" });
  if (!EMAIL.test(u.email.trim()))
    out.push({ field: "email", message: "Enter the Microsoft account email, e.g. name@ats.net" });
  else if (others.some((o) => norm(o.email) === norm(u.email)))
    out.push({ field: "email", message: "A user with this email already exists" });
  const known = new Set(roles.map((r) => norm(r.name)));
  const unknown = u.roles.filter((r) => !known.has(norm(r)));
  if (unknown.length) out.push({ field: "roles", message: `Unknown role: ${unknown.join(", ")}` });
  return out;
}

export function roleNameProblem(name: string, others: RoleLike[]): string | null {
  const n = name.trim();
  if (!n) return "Enter a role name";
  if (n.length > 40) return "At most 40 characters";
  if (others.some((r) => norm(r.name) === norm(n))) return "A role with this name already exists";
  return null;
}

export function usersWithRole(users: UserLike[], role: string): UserLike[] {
  return users.filter((u) => u.roles.some((r) => norm(r) === norm(role)));
}
