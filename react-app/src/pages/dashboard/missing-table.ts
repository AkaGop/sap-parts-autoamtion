/** The cases of missing parts as a table: on the page and in the Excel. */
import type { MissingPart } from "../../domain/missing-part";
import { t } from "../../i18n/t";
import type { StatTable } from "../../services/stats-service";

export const missingTable = (title: string, cases: readonly MissingPart[]): StatTable => ({
  key: "missing-log",
  title,
  columns: [
    { label: t("listkpi.col.part") },
    { label: t("missing.field.day") },
    { label: t("missing.field.machine") },
    { label: t("missing.field.hours"), kind: "number" },
    { label: t("missing.field.reason") },
    { label: t("missing.field.solved") },
  ],
  rows: cases.map((m) => [m.name, m.day, m.machine, m.hours, t(`missing.reason.${m.reason}`), m.solved]),
});
