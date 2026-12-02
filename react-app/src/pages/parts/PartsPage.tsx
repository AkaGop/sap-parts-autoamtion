/** Parts: list (#/parts) or one part (#/parts/SP-2026-00001). */
import { PartDetail } from "./PartDetail";
import { PartsList } from "./PartsList";

export function PartsPage({ sub }: { sub?: string }) {
  return sub ? <PartDetail id={sub} /> : <PartsList />;
}
