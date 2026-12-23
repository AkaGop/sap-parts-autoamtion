/** One part's MM01 copy view (#/sap/<part>); the old list (#/sap) is SAP Monitor now (decision 92). */
import { SapCopyView } from "./SapCopyView";

export function SapPage({ sub }: { sub: string }) {
  return <SapCopyView id={sub} />;
}
