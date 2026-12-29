/**
 * Permission keys (ARCHITECTURE.md section 6). Roles get a set of these in Settings > Roles.
 * Role names and their rights are decided later; the seeded roles are a starting point only.
 */
export const PERMISSIONS = {
  "quotes.upload": "Upload quotes and spare part lists",
  "parts.create": "Create parts",
  "parts.edit": "Edit parts",
  "parts.submit": "Finish parts (complete, ready for the text file)",
  "parts.send_back": "Open finished parts for changes",
  "parts.cancel": "Cancel parts",
  "sap.create": "Get the text file for the SAP script",
  "sap.import_results": "Import SAP results",
  "sap.enter_number": "Enter SAP numbers by hand",
  "sap.check": "Check the parts against a list from SAP",
  "parts.admin_correct": "Correct created (locked) parts",
  "masterlist.edit": "Edit the master list",
  "risks.decide": "Decide about risk parts",
  "ref.edit": "Edit reference data",
  "ref.import": "Import reference data from Excel",
  "settings.edit": "Change settings and the SAP profile",
  "users.manage": "Manage users and roles",
  "audit.view": "View the audit log",
} as const;

export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

/** Rights of the workflow before M9.8 (decision 92): roles saved with them still load, saving drops them. */
export const RETIRED_PERMISSIONS: ReadonlySet<string> = new Set([
  "parts.approve",
  "parts.bulk_edit",
  "sap.export",
]);

export function isPermission(key: string): key is Permission {
  return key in PERMISSIONS;
}

/** The role Admin always has every right, also the ones added later (user, 2026-12-18, decision 99). */
export const ADMIN_ROLE = "Admin";
export const isAdminRole = (name: string) => name.trim().toLowerCase() === ADMIN_ROLE.toLowerCase();

/** The union of the permissions of the given roles. Unknown keys are ignored. */
export function permissionsOf(
  roles: { name: string; permissions: string[] }[],
  names: string[],
): Set<Permission> {
  const wanted = new Set(names.map((n) => n.toLowerCase()));
  const out = new Set<Permission>();
  for (const r of roles)
    if (wanted.has(r.name.toLowerCase()))
      for (const p of isAdminRole(r.name) ? ALL_PERMISSIONS : r.permissions) if (isPermission(p)) out.add(p);
  return out;
}

/** Starting roles (open question: final names and rights). */
export const SEED_ROLES: { name: string; permissions: Permission[] }[] = [
  { name: ADMIN_ROLE, permissions: ALL_PERMISSIONS },
  {
    name: "Key user",
    permissions: [
      "quotes.upload",
      "parts.create",
      "parts.edit",
      "parts.submit",
      "parts.send_back",
      "parts.cancel",
      "sap.create",
      "sap.import_results",
      "sap.enter_number",
      "sap.check",
      "masterlist.edit",
      "risks.decide",
      "ref.edit",
      "audit.view",
    ],
  },
  { name: "Manager", permissions: ["parts.send_back", "parts.cancel", "risks.decide", "audit.view"] },
  { name: "Requester", permissions: ["quotes.upload", "parts.create", "parts.edit", "parts.submit"] },
];
