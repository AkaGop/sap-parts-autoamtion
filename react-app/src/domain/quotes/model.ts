/** Quote read result (M4.2) - same fields as the Python quote_extractor `Document` / `Line` (parity). */
export interface QuoteLine {
  item: string;
  supplier_part_no: string;
  manufacturer_part_no: string;
  description: string;
  long_text: string;
  qty: number | null;
  unit: string;
  unit_price: number | null;
  /** price is per this many units */
  price_per: number;
  line_value: number | null;
  moq: number | null;
  /** AT&S material number printed by the supplier */
  customer_material_no: string;
  category: string;
  delivery_days: number | null;
  discount_pct: number | null;
  country: string;
  hs_code: string;
  notes: string[];
}

export interface QuoteDoc {
  file: string;
  supplier: string;
  layout: string;
  doc_no: string;
  doc_date: string;
  valid_until: string;
  delivery_text: string;
  delivery_days: number | null;
  currency: string;
  discount_pct: number;
  items_total: number | null;
  final_amount: number | null;
  lines: QuoteLine[];
  notes: string[];
}

export const newLine = (p: Partial<QuoteLine> = {}): QuoteLine => ({
  item: "",
  supplier_part_no: "",
  manufacturer_part_no: "",
  description: "",
  long_text: "",
  qty: null,
  unit: "",
  unit_price: null,
  price_per: 1,
  line_value: null,
  moq: null,
  customer_material_no: "",
  category: "",
  delivery_days: null,
  discount_pct: null,
  country: "",
  hs_code: "",
  notes: [],
  ...p,
});

export const newDoc = (file: string, p: Partial<QuoteDoc> = {}): QuoteDoc => ({
  file,
  supplier: "",
  layout: "",
  doc_no: "",
  doc_date: "",
  valid_until: "",
  delivery_text: "",
  delivery_days: null,
  currency: "",
  discount_pct: 0,
  items_total: null,
  final_amount: null,
  lines: [],
  notes: [],
  ...p,
});

/** Python f"{x:.2f}". */
export const f2 = (x: number) => x.toFixed(2);
