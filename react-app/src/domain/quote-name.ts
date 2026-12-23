/** What a user can recognise a quote by. */
export interface QuoteNameFields {
  supplier_name?: string | null;
  quote_no?: string | null;
  file_name?: string | null;
}

/** "Hirata \u00b7 4711"; without a quote number the supplier and the file name (its id is never shown). */
export const quoteName = (q: QuoteNameFields): string =>
  [q.supplier_name, q.quote_no || q.file_name].filter(Boolean).join(" \u00b7 ");
