/**
 * The data model, defined once. Record types (types.ts), the SharePoint list blueprint
 * (sharepoint/SAP_LIST_BLUEPRINT.md, generated) and later the SharePoint adapter all come from here.
 *
 * Every record also has the system fields in SYSTEM_FIELDS (id, created/modified, version).
 */
import { MISSING_REASONS } from "./missing-part";
import { RISK_ACTIONS } from "./risk-decision";

export type FieldType =
  | "text" // single line, SharePoint "Single line of text" (max 255)
  | "note" // multi line, SharePoint "Multiple lines of text"
  | "number"
  | "bool"
  | "date" // ISO date "2026-12-02"
  | "datetime" // ISO timestamp
  | "choice"
  | "list" // string[] - stored as JSON text in SharePoint
  | "json"; // structured value - stored as JSON text in SharePoint

export interface FieldDef {
  type: FieldType;
  label: string;
  required?: boolean;
  max?: number;
  choices?: readonly string[];
  /** Indexed in SharePoint (filtered or sorted on lists that can pass 5,000 items). */
  indexed?: boolean;
  /** Unique within the entity (checked by the app; SharePoint "Enforce unique values" where possible). */
  unique?: boolean;
  help?: string;
  /** Not written into the audit log (file content); the log shows "(file, N characters)" instead. */
  noAudit?: boolean;
  /** File content (base64). SharePoint keeps it in the list SAP_Files or the library SAP_Documents, not in a column. */
  file?: boolean;
  /**
   * Written by a Power Automate flow straight into its SharePoint column (the SAP robot, decision 115): the app reads
   * the column, not its own copy. A note can come in pieces in SAP_Files (key list/id/field), read by `get` only.
   */
  flow?: boolean;
}

export interface EntityDef {
  list: string;
  label: string;
  /** Prefix for readable ids, e.g. SP-2026-00042. Without it ids are random. */
  idPrefix?: string;
  /** Field shown as the record's name (SharePoint Title). */
  title: string;
  description: string;
  /** The app also starts without this list; it is empty until the list is made (docs/GO_LIVE.md). */
  optional?: boolean;
  /** Not in a backup, and left as it is by a restore. */
  noBackup?: boolean;
  fields: Record<string, FieldDef>;
}

export const SYSTEM_FIELDS = {
  id: { type: "text", label: "App ID", required: true, indexed: true, unique: true },
  created_at: { type: "datetime", label: "Created at", required: true },
  created_by: { type: "text", label: "Created by", required: true },
  modified_at: { type: "datetime", label: "Modified at", required: true, indexed: true },
  modified_by: { type: "text", label: "Modified by", required: true },
  version: {
    type: "number",
    label: "Version",
    required: true,
    help: "Raised on every save; used to detect parallel edits",
  },
} as const satisfies Record<string, FieldDef>;

export const PART_STATUSES = ["to_fill", "ready_for_sap", "in_handover", "created", "cancelled"] as const;
export const SAP_SYSTEMS = ["C48", "P50"] as const;
export type SapSystem = (typeof SAP_SYSTEMS)[number];
export const isSapSystem = (v: string): v is SapSystem => (SAP_SYSTEMS as readonly string[]).includes(v);
export const PART_CATEGORIES = ["New part", "Consumable"] as const;
export const DE_STATES = ["empty", "suggested", "confirmed"] as const;
export const ATTACHMENT_KINDS = ["datasheet", "photo", "drawing", "quote", "other"] as const;
export type AttachmentKind = (typeof ATTACHMENT_KINDS)[number];
export const STEP_RESULTS = ["ok", "failed", "skipped"] as const;
export const QUOTE_KINDS = ["pdf", "spare_part_list"] as const;
/** The SAP robot (cloud flow + Power Automate Desktop) per SAP run; empty = the script was started by hand. */
export const ROBOT_STATES = ["waiting", "running", "done", "failed"] as const;
export const LINE_CHECKS = ["OK", "NOTE", "CHECK", "ERROR", "IN_SAP"] as const;
export const TOOL_LINE_KINDS = ["line", "name", "group", "na"] as const;
export const GLOSSARY_SOURCES = ["seed", "learned"] as const;
export const AUDIT_ACTIONS = [
  "create",
  "update",
  "delete",
  "transition",
  "import",
  "export",
  "restore",
] as const;

// Helpers keep the literal field types, so record types can be derived from the schema (types.ts).
type Extra = Partial<Omit<FieldDef, "type" | "label" | "choices">>;
const text = <const E extends Extra = object>(label: string, extra?: E) =>
  ({ type: "text", label, ...extra }) as { type: "text"; label: string } & E;
const num = <const E extends Extra = object>(label: string, extra?: E) =>
  ({ type: "number", label, ...extra }) as { type: "number"; label: string } & E;
const bool = <const E extends Extra = object>(label: string, extra?: E) =>
  ({ type: "bool", label, ...extra }) as { type: "bool"; label: string } & E;
const choice = <const C extends readonly string[], const E extends Extra = object>(
  label: string,
  choices: C,
  extra?: E,
) => ({ type: "choice", label, choices, ...extra }) as { type: "choice"; label: string; choices: C } & E;

export const SCHEMA = {
  parts: {
    list: "SAP_Parts",
    label: "Spare parts",
    idPrefix: "SP",
    title: "desc_en",
    description: "One spare part from first idea (or quote line) to SAP number.",
    fields: {
      status: choice("Status", PART_STATUSES, { required: true, indexed: true }),
      plant: text("Plant", { required: true, help: "Hidden for now; HTB3 / 0230 only (decision 33)" }),
      sap_system: choice("SAP system", SAP_SYSTEMS, { required: true, indexed: true }),
      sap_profile_id: text("SAP profile"),
      desc_en: text("Description EN", { max: 40, indexed: true }),
      desc_de: text("Description DE", { max: 40 }),
      de_state: choice("German text state", DE_STATES, { required: true }),
      desc_en_suggested: bool("EN text is a suggestion"),
      base_uom: text("Base unit of measure", { max: 3 }),
      material_group: text("Material group", { max: 9 }),
      class_name: text("Class", { indexed: true }),
      part_category: choice("Part category", PART_CATEGORIES),
      manufacturer_name: text("Manufacturer name"),
      mfr_part_no: text("Manufacturer part number", { max: 40, indexed: true }),
      manufacturer_no: text("SAP supplier / manufacturer no.", { max: 10 }),
      country_origin: text("Country of origin", { max: 3 }),
      comm_code: text("Commodity / import code"),
      military: bool("Military good"),
      price: num("Moving price (EUR)"),
      moq: num("MOQ"),
      planned_deliv_time: num("Planned delivery time (days)"),
      reorder_point: num("Reorder point"),
      mrp_controller: text("MRP controller (empty = profile default)"),
      purchasing_group: text("Purchasing group (empty = profile default)"),
      consignment: bool("Consignment stock"),
      po_text_en: { type: "note", label: "PO text EN (empty = template)" },
      po_text_de: { type: "note", label: "PO text DE (empty = template)" },
      use_for: text("Use for (lines)", { max: 255 }),
      extra_chars: { type: "json", label: "Extra characteristics (name = value)" },
      quote_id: text("Quote", { indexed: true }),
      quote_line_id: text("Quote line"),
      src_desc: text("Supplier description (quote)"),
      src_mfr_part: text("Manufacturer part no. (quote)"),
      src_qty: num("Quantity (quote)"),
      src_ref: text("Source (quote / spare part list)"),
      mnt_engineer: text("MNT engineer"),
      remarks: { type: "note", label: "Remarks" },
      create_anyway: bool("Create even if a duplicate is found"),
      submitted_by: text("Submitted by"),
      submitted_at: { type: "datetime", label: "Submitted at" },
      cancel_reason: text("Cancel reason"),
      cancelled_by: text("Cancelled by"),
      cancelled_at: { type: "datetime", label: "Cancelled at" },
      handover_batch_id: text("Hand-over batch", { indexed: true }),
      sap_matnr: text("SAP material number", { indexed: true }),
      sap_main: choice("SAP main record", STEP_RESULTS),
      sap_new: choice("SAP valuation type NEW", STEP_RESULTS),
      sap_unv: choice("SAP valuation type UNV", STEP_RESULTS),
      sap_message: { type: "note", label: "SAP message" },
      sap_created_by: text("Created in SAP by"),
      sap_created_at: { type: "datetime", label: "Created in SAP at", indexed: true },
    },
  },
  quotes: {
    list: "SAP_Quotes",
    label: "Quotes",
    idPrefix: "Q",
    title: "file_name",
    description: "One uploaded supplier quote (PDF) or AT&S spare part list (Excel).",
    fields: {
      file_name: text("File name", { required: true }),
      kind: choice("Kind", QUOTE_KINDS, { required: true }),
      layout: text("Layout / template"),
      supplier_name: text("Supplier name", { indexed: true }),
      supplier_no: text("SAP supplier no."),
      quote_no: text("Quote number", { indexed: true }),
      quote_date: { type: "date", label: "Quote date" },
      valid_until: { type: "date", label: "Valid until" },
      currency: text("Currency", { max: 3 }),
      net_total: num("Net total"),
      final_amount: num("Final amount"),
      min_order_amount: num("Minimum order amount"),
      payment_terms: text("Payment terms"),
      incoterms: text("Incoterms"),
      line_count: num("Lines"),
      check_count: num("Lines with CHECK"),
      notes: { type: "list", label: "Document notes" },
      validity_text: text("Validity as printed"),
      vat_rate: num("VAT %"),
      vat_amount: num("VAT amount"),
      inquiry_ref: text("Your inquiry / reference"),
      issues: { type: "json", label: "Document checks" },
      archived_at: { type: "datetime", label: "Archived at", help: "Empty = in work (M9.8)" },
      archived_by: text("Archived by"),
      mime: text("File type"),
      size: num("Size (bytes)"),
      content: {
        type: "note",
        label: "File content (base64)",
        noAudit: true,
        file: true,
        help: "SharePoint: kept in the library SAP_Documents, or in the list SAP_Files (parts of 60,000 characters); read only when the file is opened",
      },
    },
  },
  quoteLines: {
    list: "SAP_QuoteLines",
    label: "Quote lines",
    title: "description",
    description: "One line read from a quote, with its check result.",
    fields: {
      quote_id: text("Quote", { required: true, indexed: true }),
      pos: text("Position"),
      supplier_part_no: text("Supplier part no."),
      mfr_part_no: text("Manufacturer part no.", { indexed: true }),
      description: text("Description"),
      long_text: { type: "note", label: "Long text" },
      qty: num("Quantity"),
      unit: text("Unit"),
      unit_price: num("Unit price"),
      price_per: num("Price per"),
      line_value: num("Line value"),
      currency: text("Currency", { max: 3 }),
      discount_pct: num("Discount %"),
      net_price_eur: num("Net price EUR"),
      moq: num("MOQ"),
      lead_time_days: num("Lead time (days)"),
      ats_matnr: text("AT&S material no. (already in SAP)"),
      check: choice("Check", LINE_CHECKS, { required: true }),
      notes: { type: "list", label: "Notes" },
      source_area: { type: "json", label: "Where in the file (page, box)" },
      issues: { type: "json", label: "Line checks" },
      category: text("Category"),
      country: text("Country of origin"),
      hs_code: text("HS code"),
      part_id: text("Part created from this line", { indexed: true }),
    },
  },
  handovers: {
    list: "SAP_Handovers",
    label: "SAP runs",
    idPrefix: "HO",
    title: "file_name",
    description: "One text file for the SAP script and the results read back (SAP Monitor).",
    fields: {
      sap_system: choice("SAP system", SAP_SYSTEMS, { required: true }),
      part_ids: { type: "list", label: "Parts", required: true },
      file_name: text("File name", { required: true }),
      exported_by: text("Exported by", { required: true }),
      exported_at: { type: "datetime", label: "Exported at", required: true },
      imported_at: { type: "datetime", label: "Results imported at" },
      result_summary: text("Result summary"),
      result_rows: {
        type: "json",
        label: "Results per part",
        noAudit: true,
        help: "What SAP said per part: result, SAP number, steps, message, findings, time, seconds (SAP Monitor)",
      },
      log_info: {
        type: "json",
        label: "From the log of the script",
        noAudit: true,
        help: "Seconds of the run, where it stopped, per part the duplicate search and the seconds per step",
      },
      archived_at: { type: "datetime", label: "Archived at", help: "Empty = in work (M9.9)" },
      archived_by: text("Archived by"),
      robot_state: choice("SAP robot", ROBOT_STATES, {
        help: "Set by the SAP robot flow: waiting, running, done, failed. Empty = the script was started by hand",
        flow: true,
      }),
      robot_started_at: { type: "datetime", label: "Robot started at", flow: true },
      robot_finished_at: { type: "datetime", label: "Robot finished at", flow: true },
      robot_result: {
        type: "note",
        label: "Robot results",
        noAudit: true,
        flow: true,
        help: "The results text the robot hands back, the same as the script's results file; the app reads it",
      },
      mime: text("File type"),
      size: num("Size (bytes)"),
      content: {
        type: "note",
        label: "File content (base64)",
        noAudit: true,
        file: true,
        help: "SharePoint: kept in the list SAP_Files (parts of 60,000 characters), read only when the file is opened",
      },
    },
  },
  masterList: {
    list: "SAP_MasterList",
    label: "Master spare part list",
    title: "supplier_description",
    description: "The master spare part list (replaces Spare_Part_Master_List_HTB3.xlsx).",
    fields: {
      item_no: num("Item no.", { indexed: true }),
      supplier_description: text("Supplier product description"),
      supplier_part_no: text("Supplier spare part number"),
      manufacturer: text("Spare part manufacturer"),
      mfr_part_no: text("Manufacturer spare part number", { indexed: true }),
      standard_designation: text("Standard designation"),
      quantity: num("Quantity"),
      unit: text("Unit"),
      moq: num("MOQ"),
      price: num("Spare part price"),
      currency: text("Currency", { max: 3 }),
      lead_time: text("Lead time"),
      min_stock: num("Suggested minimum stock"),
      part_type: text("Type (spare part / Consumable)"),
      storage_conditions: text("Special storage conditions"),
      sap_matnr: text("AT&S SAP number", { indexed: true, unique: true }),
      sap_created_by: text("SAP master data created by"),
      date: { type: "date", label: "Date", indexed: true },
      supplier: text("Spare part supplier"),
      country_origin: text("Country of origin"),
      machine_manufacturer: text("Machine manufacturer"),
      mnt_engineer: text("MNT engineer"),
      comments: { type: "note", label: "Comments" },
      transfer_flag: text("Transfer SAP spare part list"),
      part_id: text("Part", { indexed: true }),
      sap_system: choice("SAP system", SAP_SYSTEMS),
    },
  },
  classes: {
    list: "SAP_Classes",
    label: "Classes",
    title: "class_name",
    description: "Allowed classification classes (Material_Code.xlsx).",
    fields: {
      class_name: text("Class", { required: true, unique: true, indexed: true }),
      keyword: text("Keyword", { required: true }),
      language: text("Language"),
      class_type: text("Type"),
      active: bool("Active", { required: true }),
    },
  },
  toolLines: {
    list: "SAP_ToolLines",
    label: "Tool lines",
    title: "code",
    description: "Allowed 'Use for' entries: lines, names for several lines, groups, N/A (Tool_lines.xlsx).",
    fields: {
      code: text("Code", { required: true, unique: true }),
      meaning: text("Meaning"),
      kind: choice("Kind", TOOL_LINE_KINDS, { required: true }),
      members: { type: "list", label: "Lines in this group" },
      active: bool("Active", { required: true }),
    },
  },
  suppliers: {
    list: "SAP_Suppliers",
    label: "Suppliers",
    title: "name",
    description: "SAP supplier master (Supplier_Master_List.xlsx).",
    fields: {
      supplier_no: text("Supplier number", { required: true, unique: true, indexed: true }),
      name: text("Name", { required: true, indexed: true }),
      search_term: text("Search term"),
      country: text("Country"),
      postal_code: text("Postal code"),
      city: text("City"),
      por: text("POr"),
      active: bool("Active", {
        help: "Empty = active. A supplier that parts use is deactivated, not deleted (decision 50)",
      }),
    },
  },
  supplierAliases: {
    list: "SAP_SupplierAliases",
    label: "Supplier aliases",
    title: "quote_name",
    description: "Supplier name as written in quotes -> SAP supplier no. (Suppliers.xlsx, learned).",
    fields: {
      quote_name: text("Supplier (as in the quotes)", { required: true, unique: true }),
      supplier_no: text("SAP supplier no."),
      country: text("Country of origin"),
      manufacturer_name: text("Manufacturer name"),
      note: text("Note"),
    },
  },
  glossary: {
    list: "SAP_Glossary",
    label: "Glossary EN-DE",
    title: "en",
    description: "English-German terms; learned entries come from confirmed texts (Glossary_EN_DE.xlsx).",
    fields: {
      en: text("English", { required: true, indexed: true }),
      de: text("German", { required: true }),
      note: text("Note"),
      source: choice("Source", GLOSSARY_SOURCES, { required: true }),
      sap_matnr: text("SAP number (learned)"),
    },
  },
  charMap: {
    list: "SAP_CharMap",
    label: "CharMap",
    title: "characteristic",
    description: "Classification characteristic -> part field it is filled from.",
    fields: {
      characteristic: text("Characteristic (as in classification)", { required: true, unique: true }),
      part_field: text("Filled from part field", { required: true }),
    },
  },
  materialGroups: {
    list: "SAP_MaterialGroups",
    label: "Material groups",
    title: "code",
    description: "Material groups allowed for spare parts (3601-3608).",
    fields: {
      code: text("Code", { required: true, unique: true }),
      meaning: text("Meaning", { required: true }),
      active: bool("Active", { required: true }),
    },
  },
  exchangeRates: {
    list: "SAP_ExchangeRates",
    label: "Exchange rates",
    title: "currency",
    description: "Currency -> EUR (exchange_rates.txt).",
    fields: {
      currency: text("Currency", { required: true, max: 3, unique: true }),
      rate_to_eur: num("1 unit = x EUR", { required: true }),
      valid_from: { type: "date", label: "Valid from" },
    },
  },
  sapProfiles: {
    list: "SAP_Profiles",
    label: "SAP profiles",
    title: "name",
    description: "The SAP default values for one plant (Defaults sheet). One profile: HTB3 / 0230.",
    fields: {
      name: text("Name", { required: true, unique: true }),
      plant: text("Plant", { required: true }),
      values: { type: "json", label: "SAP default values", required: true },
    },
  },
  settings: {
    list: "SAP_Settings",
    label: "Settings",
    title: "key",
    description: "One app setting per row (described in config/settings-registry.ts).",
    fields: {
      key: text("Key", { required: true, unique: true }),
      value: { type: "json", label: "Value" },
    },
  },
  users: {
    list: "SAP_Users",
    label: "Users",
    title: "name",
    description: "People who use the app and their roles (matched to the Microsoft sign-in by email).",
    fields: {
      email: text("Email", { required: true, unique: true, indexed: true }),
      name: text("Name", { required: true }),
      roles: { type: "list", label: "Roles", required: true },
      active: bool("Active", { required: true }),
    },
  },
  roles: {
    list: "SAP_Roles",
    label: "Roles",
    title: "name",
    description: "Roles and their permission keys (role names decided later).",
    fields: {
      name: text("Name", { required: true, unique: true }),
      permissions: { type: "list", label: "Permissions", required: true },
    },
  },
  attachments: {
    list: "SAP_Attachments",
    label: "Attachments",
    title: "file_name",
    description:
      "Files of a part (datasheet, photo, drawing). Local mode: the file is kept in the browser; SharePoint: library SAP_Documents or list SAP_Files, read only when the file is opened (decisions 71, 122).",
    fields: {
      part_id: text("Part", { required: true, indexed: true }),
      file_name: text("File name", { required: true, max: 200 }),
      kind: choice("Kind", ATTACHMENT_KINDS, { required: true }),
      mime: text("File type"),
      size: num("Size (bytes)", { required: true }),
      content: {
        type: "note",
        label: "File content (base64)",
        noAudit: true,
        file: true,
        help: "SharePoint: kept in the library SAP_Documents, or in the list SAP_Files (parts of 60,000 characters); read only when the file is opened",
      },
    },
  },
  audit: {
    list: "SAP_AuditLog",
    label: "Audit log",
    title: "summary",
    description: "Who changed what and when. Written by the app on every save; never edited.",
    fields: {
      at: { type: "datetime", label: "At", required: true, indexed: true },
      by: text("By", { required: true, indexed: true }),
      entity: text("Entity", { required: true, indexed: true }),
      record_id: text("Record", { required: true, indexed: true }),
      action: choice("Action", AUDIT_ACTIONS, { required: true }),
      summary: text("Summary"),
      changes: { type: "json", label: "Changes (field: old -> new)" },
    },
  },
  errors: {
    list: "SAP_ErrorLog",
    label: "Error log",
    title: "message",
    description: "What went wrong in the app, for support. Written by the app only; nothing leaves the site.",
    optional: true,
    noBackup: true,
    fields: {
      at: { type: "datetime", label: "At", required: true, indexed: true },
      by: text("By", { required: true, indexed: true }),
      app_version: text("App version", { required: true }),
      script_version: text("SAP script version"),
      page: text("Page"),
      message: text("Message shown", { required: true }),
      detail: { type: "note", label: "Technical detail" },
    },
  },
  machineNames: {
    list: "SAP_MachineNames",
    label: "Machine manufacturers",
    title: "use_for",
    description: "Master list: the machine manufacturer that belongs to a Use for name.",
    optional: true,
    fields: {
      use_for: text("Use for", { required: true, unique: true }),
      manufacturer: text("Machine manufacturer", { required: true }),
    },
  },
  riskDecisions: {
    list: "SAP_RiskDecisions",
    label: "Decisions about risk parts",
    title: "name",
    description:
      "Dashboard, Risks: what the team decided about a part with a long delivery and no minimum stock.",
    optional: true,
    fields: {
      name: text("Part name"),
      part: text("Part", {
        required: true,
        unique: true,
        indexed: true,
        help: "Its row in the master list; a test part of C48: the part itself",
      }),
      stops: bool("Stops a machine", { required: true }),
      action: choice("What we do", RISK_ACTIONS),
      who: text("Who"),
      until: { type: "date", label: "Until" },
      done: bool("Done"),
      note: { type: "note", label: "Note" },
    },
  },
  missingParts: {
    list: "SAP_MissingParts",
    label: "Missing parts",
    title: "name",
    description:
      "Dashboard, Missing parts: a part was needed and was not there, and how long the machine stood.",
    optional: true,
    fields: {
      name: text("Part name", { required: true }),
      part: text("Part", { indexed: true, help: "Its row in the master list; empty: it is not in the list" }),
      day: { type: "date", label: "Day", required: true, indexed: true },
      machine: text("Machine", { required: true }),
      hours: num("Hours the machine stood", { required: true, help: "0 = it did not stop" }),
      reason: choice("Why it was missing", MISSING_REASONS, { required: true }),
      solved: { type: "note", label: "How it was solved" },
    },
  },
} as const satisfies Record<string, EntityDef>;

export type EntityName = keyof typeof SCHEMA;
export const ENTITY_NAMES = Object.keys(SCHEMA) as EntityName[];
const defs: Record<string, EntityDef> = SCHEMA;
/** Lists the app can start without. */
export const isOptional = (table: string) => !!defs[table]?.optional;
/** What a backup holds. */
export const BACKUP_ENTITIES = ENTITY_NAMES.filter((e) => !defs[e]!.noBackup);

/**
 * Fields taken out of SCHEMA (they were never filled): records and backups saved before 2026-12-21 still have them.
 * They are dropped when read, otherwise such a record could not be saved again ("Unknown field").
 */
const RETIRED_FIELDS: Partial<Record<EntityName, readonly string[]>> = {
  parts: ["approved_by", "approved_at"],
  quotes: ["file_ref", "contact_person"],
  handovers: ["file_ref", "result_file_ref"],
  roles: ["field_groups"],
  attachments: ["file_ref"],
};

/** The record without retired fields. */
export function withoutRetired<T extends object>(entity: EntityName, row: T): T {
  const old = (RETIRED_FIELDS[entity] ?? []).filter((f) => f in row);
  if (!old.length) return row;
  return Object.fromEntries(Object.entries(row).filter(([k]) => !old.includes(k))) as T;
}
