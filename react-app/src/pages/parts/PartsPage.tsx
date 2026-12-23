/** Parts: the three steps and the quotes in work (#/parts) or one part (#/parts/SP-2026-00001). */
import { PartDetail } from "./PartDetail";
import { PartsHome } from "./PartsHome";

export function PartsPage({ sub }: { sub?: string }) {
  return sub ? <PartDetail id={sub} /> : <PartsHome />;
}
