/** App-wide state: data service, who is acting, and their rights. */
import { createContext, useContext } from "react";
import type { Permission } from "../domain/permissions";
import type { User } from "../domain/types";
import type { Access } from "../identity/access";
import type { DataService } from "../services/data-service";

export interface AppState {
  ds: DataService;
  access: Access;
  can(p: Permission): boolean;
  /** Local mode only: the test users you can act as. */
  testUsers: User[];
  actAs(email: string | null): void;
  /** Re-read users and roles (after they were edited). */
  refreshAccess(): Promise<void>;
  /** Local mode: delete all parts and quotes; reference data, users and settings stay. */
  deleteWorkData?: () => Promise<{ parts: number; quotes: number }>;
}

export const AppContext = createContext<AppState | null>(null);

export function useApp(): AppState {
  const s = useContext(AppContext);
  if (!s) throw new Error("useApp outside AppContext");
  return s;
}
