/**
 * The tabs of the dashboard below the filter (decisions 128 to 130). Each one answers its own question and gets the same
 * parts, already filtered. A figure has one home: it is on one tab only (tests/unit/list-tab.test.tsx checks it).
 */
import { moneyView, summaryView, suppliersView } from "./management-views";
import { missingView, risksView, workView } from "./team-views";
import type { Input, StatTab, View } from "./view-types";

export const VIEWS: Record<StatTab, (input: Input) => View> = {
  summary: summaryView,
  money: moneyView,
  suppliers: suppliersView,
  risks: risksView,
  missing: missingView,
  work: workView,
};
