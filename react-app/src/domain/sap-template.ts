/**
 * The SP_input_template.xlsx "Parts" sheet columns (Python PART_COLUMNS + OPTIONAL_COLUMNS), in sheet order.
 * Export for SAP writes them; CharMap refers to them by header.
 */
export interface TemplateColumn {
  key: string;
  header: string;
  required: boolean;
  /** Filled by SAP / the Python tool after creation. */
  output?: boolean;
  optional?: boolean;
}

export const TEMPLATE_COLUMNS: readonly TemplateColumn[] = [
  { key: "create", header: "Create (Y/N)", required: true },
  { key: "desc_en", header: "Description EN (max 40)", required: true },
  { key: "desc_de", header: "Description DE (max 40)", required: true },
  { key: "base_uom", header: "Base UoM", required: true },
  { key: "material_group", header: "Material group (36..)", required: true },
  { key: "class_name", header: "Class (ECL_B_..)", required: true },
  { key: "manufacturer_name", header: "Manufacturer name (text)", required: false },
  { key: "mfr_part_no", header: "Mfr Part Number", required: true },
  { key: "manufacturer_no", header: "Manufact. / supplier no. (SAP)", required: true },
  { key: "comm_code", header: "Comm./imp. code no.", required: false },
  { key: "country_origin", header: "Country of origin", required: true },
  { key: "military", header: "Military good (Y/N)", required: false },
  { key: "po_text_en", header: "PO text EN (blank = part no. + description)", required: false },
  { key: "po_text_de", header: "PO text DE (blank = copy of EN)", required: false },
  { key: "reorder_point", header: "Reorder point", required: true },
  { key: "mrp_controller_row", header: "MRP controller (blank = default)", required: false },
  { key: "consignment", header: "Consignment stock (Y/N)", required: false },
  { key: "planned_deliv_time", header: "Planned deliv. time (days)", required: true },
  { key: "part_category", header: "Part category (New part / Consumable)", required: true },
  { key: "price", header: "Moving price", required: true },
  { key: "purchasing_group_row", header: "Purchasing group (blank = default)", required: false },
  { key: "extra_chars", header: "Extra characteristics (Descr=Value; ...)", required: false },
  { key: "out_matnr", header: "SAP Material No", required: false, output: true },
  { key: "out_main", header: "Main record", required: false, output: true },
  { key: "out_new", header: "Val. type NEW", required: false, output: true },
  { key: "out_unv", header: "Val. type UNV", required: false, output: true },
  { key: "out_status", header: "Status", required: false, output: true },
  { key: "out_message", header: "Message", required: false, output: true },
  { key: "out_time", header: "Processed at", required: false, output: true },
  { key: "ignore_dup", header: "Create even if found in SAP (Y)", required: false, optional: true },
  { key: "moq", header: "MOQ (min. order qty)", required: false, optional: true },
  {
    key: "lines",
    header: "Use for (lines), e.g. DSM; ECP; FET or HIRATA MAG or N/A",
    required: false,
    optional: true,
  },
  { key: "src_desc", header: "Supplier description (quote)", required: false, optional: true },
  { key: "src_mfr_part", header: "Manufacturer part no. (quote)", required: false, optional: true },
  { key: "src_qty", header: "Quantity (quote)", required: false, optional: true },
  { key: "mnt_engineer", header: "MNT engineer", required: false, optional: true },
  { key: "src_ref", header: "Source (quote / spare part list)", required: false, optional: true },
];

/** Headers a CharMap row may point to (input columns only). */
export const CHARMAP_TARGETS: readonly string[] = TEMPLATE_COLUMNS.filter((c) => !c.output).map(
  (c) => c.header,
);
