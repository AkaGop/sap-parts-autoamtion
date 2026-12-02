/** SAP hand-over: Ready-for-SAP queue (#/sap) or one part's MM01 copy view (#/sap/SP-2026-00009). */
import { SapCopyView } from "./SapCopyView";
import { SapQueue } from "./SapQueue";

export function SapPage({ sub }: { sub?: string }) {
  return sub ? <SapCopyView id={sub} /> : <SapQueue />;
}
