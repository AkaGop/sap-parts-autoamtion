/**
 * Parts list (M3.1, M7.6): columns, filters, search, sort, tab counts, saved views - pure functions.
 * M7.6 (decision 74): tabs group the statuses (To fill · [Ready for check] · With SAP · Created · All); cancelled
 * parts only in All with "Show cancelled"; the internal id is not a column (users never see it).
 */
import { PART_STATUSES, SAP_SYSTEMS, SCHEMA, type FieldDef } from "./schema";

export type PartStatus = (typeof PART_STATUSES)[number];
/** List tabs; the statuses in the data are unchanged. */
export type PartTab = "to_fill" | "ready_for_check" | "with_sap" | "created" | "all";
export const PART_TABS: readonly PartTab[] = ["to_fill", "ready_for_check", "with_sap", "created", "all"];

/** The tab a status belongs to (cancelled: only All, with "Show cancelled"). */
export function tabOf(status: unknown): PartTab | null {
  if (status === "ready_for_sap" || status === "in_handover") return "with_sap";
  if (status === "to_fill" || status === "ready_for_check" || status === "created") return status;
  return null;
}

/** Tabs shown: "Ready for check" only while the approval step is on (or a part still waits there). */
export function tabsFor(approvalOn: boolean, waitingForCheck = 0): PartTab[] {
  return PART_TABS.filter((t) => t !== "ready_for_check" || approvalOn || waitingForCheck > 0);
}
type Row = Record<string, unknown> & { id: string };

const FIELDS: Record<string, FieldDef> = SCHEMA.parts.fields;

/** Columns the user can show. `id` and system dates are not schema fields, so they get their own labels. */
export const PART_COLUMNS: readonly { key: string; label: string; type: string }[] = [
  ...[
    "status",
    "desc_en",
    "desc_de",
    "mfr_part_no",
    "manufacturer_name",
    "manufacturer_no",
    "material_group",
    "class_name",
    "use_for",
    "price",
    "moq",
    "planned_deliv_time",
    "sap_system",
    "sap_matnr",
    "part_category",
    "mnt_engineer",
    "submitted_by",
    "approved_by",
    "handover_batch_id",
    "quote_id",
  ].map((k) => ({ key: k, label: FIELDS[k]!.label, type: FIELDS[k]!.type })),
  { key: "created_by", label: "Created by", type: "text" },
  { key: "modified_at", label: "Changed", type: "datetime" },
  { key: "next_step", label: "Next step", type: "text" },
];
/** Columns that are not sortable (computed per row). */
export const UNSORTABLE = new Set(["next_step"]);

export const DEFAULT_COLUMNS = [
  "desc_en",
  "status",
  "next_step",
  "mfr_part_no",
  "manufacturer_name",
  "material_group",
  "use_for",
  "price",
  "sap_matnr",
  "modified_at",
];

/** Fields the search box looks in. */
export const SEARCH_FIELDS = [
  "id",
  "desc_en",
  "desc_de",
  "mfr_part_no",
  "manufacturer_name",
  "manufacturer_no",
  "class_name",
  "use_for",
  "sap_matnr",
  "src_desc",
  "remarks",
];

export interface PartQuery {
  /** the tab */
  status: PartTab;
  search: string;
  sapSystem: string; // "" = all
  materialGroup: string; // "" = all
  mine: boolean;
  showCancelled: boolean;
  sort: { field: string; dir: "asc" | "desc" };
  columns: string[];
}

export const DEFAULT_QUERY: PartQuery = {
  status: "to_fill",
  search: "",
  sapSystem: "",
  materialGroup: "",
  mine: false,
  showCancelled: false,
  sort: { field: "modified_at", dir: "desc" },
  columns: DEFAULT_COLUMNS,
};

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v));

/** A part is "mine" when I created, submitted or am the MNT engineer of it (any case). */
export function isMine(p: Row, me: string): boolean {
  const m = me.trim().toLowerCase();
  return !!m && [p.created_by, p.submitted_by].some((v) => text(v).toLowerCase() === m);
}

/** Every filter except the status tab (the tabs show counts for the other filters). */
export function matchesFilters(p: Row, q: PartQuery, me: string): boolean {
  if (q.sapSystem && p.sap_system !== q.sapSystem) return false;
  if (q.materialGroup && text(p.material_group) !== q.materialGroup) return false;
  if (q.mine && !isMine(p, me)) return false;
  const words = q.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  // every word must appear in one of the search fields (order free: "sensor m12" finds "M12 Inductive Sensor")
  if (words.length) {
    const hay = SEARCH_FIELDS.map((f) => text(p[f]).toLowerCase()).join("\u0001");
    if (!words.every((w) => hay.includes(w))) return false;
  }
  return true;
}

export function comparePartValues(a: unknown, b: unknown): number {
  const ea = a === null || a === undefined || a === "";
  const eb = b === null || b === undefined || b === "";
  if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1; // empty last, both directions
  if (typeof a === "number" && typeof b === "number") return a - b;
  return text(a).localeCompare(text(b), "en", { numeric: true, sensitivity: "base" });
}

const STATUS_ORDER = new Map(PART_STATUSES.map((s, i) => [s as string, i]));

/** The part belongs in this tab (All: everything except cancelled, unless "Show cancelled"). */
export function inTab(p: Row, q: Pick<PartQuery, "status" | "showCancelled">): boolean {
  if (q.status === "all") return p.status !== "cancelled" || q.showCancelled;
  return tabOf(p.status) === q.status;
}

export function applyPartQuery<T extends Row>(parts: T[], q: PartQuery, me: string): T[] {
  const out = parts.filter((p) => inTab(p, q) && matchesFilters(p, q, me));
  const { field, dir } = q.sort;
  const sign = dir === "desc" ? -1 : 1;
  return out.sort((a, b) => {
    const [x, y] =
      field === "status"
        ? [STATUS_ORDER.get(text(a.status)), STATUS_ORDER.get(text(b.status))]
        : [a[field], b[field]];
    const ex = x === null || x === undefined || x === "";
    const ey = y === null || y === undefined || y === "";
    if (ex || ey) return ex === ey ? a.id.localeCompare(b.id) : ex ? 1 : -1;
    return sign * comparePartValues(x, y) || a.id.localeCompare(b.id);
  });
}

/** Counts per tab for the current filters. */
export function statusCounts(parts: Row[], q: PartQuery, me: string): Record<PartTab, number> {
  const out = Object.fromEntries(PART_TABS.map((t) => [t, 0])) as Record<PartTab, number>;
  for (const p of parts)
    if (matchesFilters(p, q, me)) {
      if (inTab(p, { status: "all", showCancelled: q.showCancelled })) out.all++;
      const t = tabOf(p.status);
      if (t) out[t]++;
    }
  return out;
}

/** Old saved tab values (before M7.6 the tabs were statuses). */
const OLD_TABS: Record<string, PartTab> = {
  ready_for_sap: "with_sap",
  in_handover: "with_sap",
  cancelled: "all",
};

/* ---------------- saved views (decision 53: per person, in this browser) ---------------- */

export interface SavedView {
  name: string;
  query: PartQuery;
}

const COLUMN_KEYS = new Set(PART_COLUMNS.map((c) => c.key));

/** Bring an untrusted stored query into shape: unknown values fall back to the defaults. */
export function cleanQuery(raw: unknown): PartQuery {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const sort = (r.sort && typeof r.sort === "object" ? r.sort : {}) as Record<string, unknown>;
  const columns = Array.isArray(r.columns)
    ? r.columns.filter((c): c is string => typeof c === "string" && COLUMN_KEYS.has(c))
    : [];
  const status: PartTab = PART_TABS.includes(r.status as PartTab)
    ? (r.status as PartTab)
    : (OLD_TABS[r.status as string] ?? DEFAULT_QUERY.status);
  return {
    status,
    search: typeof r.search === "string" ? r.search.slice(0, 200) : "",
    sapSystem: SAP_SYSTEMS.includes(r.sapSystem as never) ? (r.sapSystem as string) : "",
    materialGroup:
      typeof r.materialGroup === "string" && /^\d{0,4}$/.test(r.materialGroup) ? r.materialGroup : "",
    mine: r.mine === true,
    showCancelled: r.showCancelled === true || r.status === "cancelled",
    sort: {
      field:
        typeof sort.field === "string" && COLUMN_KEYS.has(sort.field) && !UNSORTABLE.has(sort.field)
          ? sort.field
          : DEFAULT_QUERY.sort.field,
      dir: sort.dir === "asc" ? "asc" : sort.dir === "desc" ? "desc" : DEFAULT_QUERY.sort.dir,
    },
    columns: columns.length ? [...new Set(columns)] : [...DEFAULT_COLUMNS],
  };
}

export function parseViews(json: string | null): SavedView[] {
  try {
    const arr: unknown = JSON.parse(json ?? "[]");
    if (!Array.isArray(arr)) return [];
    const out: SavedView[] = [];
    for (const v of arr) {
      const name =
        v && typeof v === "object" && typeof (v as SavedView).name === "string"
          ? (v as SavedView).name.trim()
          : "";
      if (name && !out.some((x) => x.name.toLowerCase() === name.toLowerCase()))
        out.push({ name: name.slice(0, 60), query: cleanQuery((v as SavedView).query) });
    }
    return out.slice(0, 30);
  } catch {
    return [];
  }
}

/** Add or replace a view by name (any case). Returns the new list or an error message. */
export function upsertView(views: SavedView[], name: string, query: PartQuery): SavedView[] | string {
  const n = name.trim();
  if (!n) return "Give the view a name";
  if (n.length > 60) return "The name can have at most 60 characters";
  const rest = views.filter((v) => v.name.toLowerCase() !== n.toLowerCase());
  if (rest.length >= 30) return "At most 30 saved views - delete one first";
  return [...rest, { name: n, query: cleanQuery(query) }].sort((a, b) => a.name.localeCompare(b.name));
}
