/** SAP hand-over: the list (#/sap) or one part's MM01 copy view (#/sap/<part>). */
import { SapCopyView } from "./SapCopyView";
import { SapQueue } from "./SapQueue";

export function SapPage({ sub }: { sub?: string }) {
  return sub ? <SapCopyView id={sub} /> : <SapQueue />;
}
