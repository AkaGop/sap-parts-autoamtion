/**
 * Who is acting and what they may do. Rules:
 * - Power Apps: the user row with the same email (active) gives the roles. Unknown people get no rights.
 * - First-time setup (as ABF): while no active user with "users.manage" has an email, the signed-in
 *   person gets every right, so they can set up users.
 * - Local mode: act as any active user from the Users list (role switcher); default the local admin.
 */
import { ALL_PERMISSIONS, permissionsOf, type Permission } from "../domain/permissions";
import type { Role, User } from "../domain/types";
import type { SignedInUser } from "./current-user";

export interface Access {
  name: string;
  email: string;
  source: SignedInUser["source"];
  roles: string[];
  permissions: Set<Permission>;
  /** Local mode: acting as another (test) user. */
  actingAs: boolean;
  firstTimeSetup: boolean;
}

const same = (a?: string | null, b?: string | null) =>
  !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

export function resolveAccess(
  signedIn: SignedInUser,
  users: User[],
  roles: Role[],
  actAsEmail?: string | null,
): Access {
  const active = users.filter((u) => u.active);
  if (signedIn.source === "local") {
    const row =
      active.find((u) => same(u.email, actAsEmail)) ?? active.find((u) => same(u.email, signedIn.email));
    if (row)
      return {
        name: row.name,
        email: row.email,
        source: "local",
        roles: row.roles,
        permissions: permissionsOf(roles, row.roles),
        actingAs: !same(row.email, signedIn.email),
        firstTimeSetup: false,
      };
  }
  const managers = active.filter((u) => u.email && permissionsOf(roles, u.roles).has("users.manage"));
  if (managers.length === 0)
    return {
      ...signedIn,
      roles: [],
      permissions: new Set(ALL_PERMISSIONS),
      actingAs: false,
      firstTimeSetup: true,
    };
  const row = active.find((u) => same(u.email, signedIn.email));
  return {
    ...signedIn,
    name: row?.name || signedIn.name,
    roles: row?.roles ?? [],
    permissions: row ? permissionsOf(roles, row.roles) : new Set(),
    actingAs: false,
    firstTimeSetup: false,
  };
}
