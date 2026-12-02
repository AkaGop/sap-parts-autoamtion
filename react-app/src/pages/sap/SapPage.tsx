/** SAP hand-over: queue (#/sap), one part's MM01 copy view (#/sap/SP-...) or one hand-over batch (#/sap/HO-...). */
import { HandoverDetail } from "./HandoverDetail";
import { SapCopyView } from "./SapCopyView";
import { SapQueue } from "./SapQueue";

export function SapPage({ sub }: { sub?: string }) {
  if (!sub) return <SapQueue />;
  return sub.startsWith("HO-") ? <HandoverDetail id={sub} /> : <SapCopyView id={sub} />;
}
