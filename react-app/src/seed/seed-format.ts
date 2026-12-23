import type { EntityName } from "../domain/schema";
import type { NewRecord } from "../domain/types";

/** public/seed/seed.json: data fields per entity (no system fields; the app adds them on load). */
export interface SeedFile {
  format: 1;
  source: string;
  entities: { [E in EntityName]?: NewRecord<E>[] };
}
