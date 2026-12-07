/**
 * Permission keys (ARCHITECTURE.md section 6). Roles get a set of these in Settings > Roles.
 * Role names and their rights are decided later; the seeded roles are a starting point only.
 */
export const PERMISSIONS = {
  "quotes.upload": "Upload quotes and spare part lists",
  "parts.create": "Create parts",
  "parts.edit": "Edit parts",
  "parts.bulk_edit": "Edit many parts at once",
  "parts.submit": "Submit parts (mark complete)",
  "parts.approve": "Approve parts",
  "parts.send_back": "Send parts back to To fill",
  "parts.cancel": "Cancel parts",
  "sap.export": "Export for SAP (Excel, not shown at the moment)",
  "sap.create": "Create in SAP (SAP script / robot)",
  "sap.import_results": "Import SAP results",
  "sap.enter_number": "Enter SAP numbers by hand",
  "parts.admin_correct": "Correct created (locked) parts",
  "masterlist.edit": "Edit the master list",
  "ref.edit": "Edit reference data",
  "ref.import": "Import reference data from Excel",
  "settings.edit": "Change settings and the SAP profile",
  "users.manage": "Manage users and roles",
  "audit.view": "View the audit log",
} as const;

export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export function isPermission(key: string): key is Permission {
  return key in PERMISSIONS;
}

/** The union of the permissions of the given roles. Unknown keys are ignored. */
export function permissionsOf(
  roles: { name: string; permissions: string[] }[],
  names: string[],
): Set<Permission> {
  const wanted = new Set(names.map((n) => n.toLowerCase()));
  const out = new Set<Permission>();
  for (const r of roles)
    if (wanted.has(r.name.toLowerCase())) for (const p of r.permissions) if (isPermission(p)) out.add(p);
  return out;
}

/** Starting roles (open question: final names and rights). */
export const SEED_ROLES: { name: string; permissions: Permission[] }[] = [
  { name: "Admin", permissions: ALL_PERMISSIONS },
  {
    name: "Key user",
    permissions: [
      "quotes.upload",
      "parts.create",
      "parts.edit",
      "parts.bulk_edit",
      "parts.submit",
      "parts.approve",
      "parts.send_back",
      "parts.cancel",
      "sap.export",
      "sap.create",
      "sap.import_results",
      "sap.enter_number",
      "masterlist.edit",
      "ref.edit",
      "audit.view",
    ],
  },
  { name: "Manager", permissions: ["parts.approve", "parts.send_back", "parts.cancel", "audit.view"] },
  { name: "Requester", permissions: ["quotes.upload", "parts.create", "parts.edit", "parts.submit"] },
];
