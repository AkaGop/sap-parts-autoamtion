/**
 * Which rights allow a change in a list (M11.2). The data service refuses every write without one of them, so no page
 * and no service can forget the check. The services still check the exact right of the step.
 */
import type { Permission } from "./permissions";
import type { EntityName } from "./schema";

const REFERENCE: readonly Permission[] = ["ref.edit", "ref.import"];
/** results from SAP: the part, its run, its master list row and the learned text */
const RESULTS: readonly Permission[] = ["sap.import_results", "sap.enter_number"];

export const WRITE_RIGHTS: Record<EntityName, readonly Permission[]> = {
  parts: [
    "parts.create",
    "parts.edit",
    "parts.submit",
    "parts.send_back",
    "parts.cancel",
    "parts.admin_correct",
    "sap.create",
    ...RESULTS,
    "settings.edit",
  ],
  quotes: ["quotes.upload", "settings.edit"],
  quoteLines: ["quotes.upload", "parts.create", "settings.edit"],
  handovers: ["sap.create", ...RESULTS, "parts.cancel", "settings.edit"],
  attachments: ["parts.edit", "parts.cancel", "settings.edit"],
  masterList: ["masterlist.edit", ...RESULTS, "settings.edit"],
  classes: REFERENCE,
  toolLines: REFERENCE,
  suppliers: REFERENCE,
  supplierAliases: REFERENCE,
  glossary: [...REFERENCE, ...RESULTS],
  charMap: REFERENCE,
  materialGroups: REFERENCE,
  exchangeRates: REFERENCE,
  sapProfiles: ["settings.edit"],
  // sap.check: only the row with the figures of the checks (sap-check-service.ts)
  settings: ["settings.edit", "sap.check"],
  users: ["users.manage"],
  roles: ["users.manage"],
  // only the app writes it, with DataService.log
  audit: [],
  // only the app writes it, with DataService.keepError
  errors: [],
  machineNames: REFERENCE,
  riskDecisions: ["risks.decide"],
  missingParts: ["parts.create"],
};

/** A backup replaces everything, users and roles too. */
export const RESTORE_RIGHTS: readonly Permission[] = ["settings.edit", "users.manage"];
