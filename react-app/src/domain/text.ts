/** A stored value as text: null / undefined -> "" (Python cell_str). Used by checks, export, duplicates and lists. */
export const asText = (v: unknown): string => (v === null || v === undefined ? "" : String(v));

/** The same, without spaces at the ends. */
export const trimText = (v: unknown): string => asText(v).trim();
