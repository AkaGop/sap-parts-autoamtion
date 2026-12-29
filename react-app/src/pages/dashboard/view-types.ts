/** What a tab of the dashboard gets and what it gives back (views.tsx). */
import type { DashFilter } from "../../domain/dash-figures";
import type { ListPart } from "../../domain/list-stats";
import type { KpiDay } from "../../services/kpi-history-service";
import type { StatData, StatTable } from "../../services/stats-service";
import type { Pick, Show } from "./figure-kit";

export type StatTab = "summary" | "money" | "suppliers" | "risks" | "missing" | "work";

export interface Input {
  data: StatData;
  /** the parts of the filter */
  parts: ListPart[];
  f: DashFilter;
  today: Date;
  /** the management figures of last month; null = none kept, or the filter counts other parts */
  before: KpiDay | null;
  show: Show;
  /** something was saved on the tab: read again */
  reload: () => void;
}
export interface View {
  tables: StatTable[];
  /** parts shown before a click; none = no table yet */
  first?: Pick;
  body: React.ReactNode;
}
