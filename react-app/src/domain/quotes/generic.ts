/** General reader for unknown layouts - ported in M4.3. */
import type { QuoteDoc } from "./model";
import type { ParseInput } from "./templates";

export const readGeneric: (doc: QuoteDoc, input: ParseInput) => void = () => undefined;
