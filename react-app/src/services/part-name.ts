/**
 * How a part is named in messages from the services (decision 74: the internal id is never shown):
 * its English description, else the manufacturer part number. Pages use `partLabel` (same rule, with a text
 * for a part without either).
 */
import { trimText } from "../domain/text";

export const nameOf = (p: { id: string; desc_en?: unknown; mfr_part_no?: unknown }): string =>
  trimText(p.desc_en) || trimText(p.mfr_part_no) || "New part";
