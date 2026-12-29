/** Dashboard, the tabs for the team (decision 130): which part needs a decision, and how well do we work. */
import { firstTry, STEPS, timePerPart, type Step } from "../../domain/analytics";
import { deliverySteps, inStep } from "../../domain/dash-figures";
import {
  averageDays,
  costOf,
  groupParts,
  hasMinStock,
  inGroup,
  isRisk,
  missingFields,
  type ListPart,
} from "../../domain/list-stats";
import { byOrder } from "../../domain/management";
import { t, type TextKey } from "../../i18n/t";
import { BarList, ColumnChart } from "../../ui/charts";
import { Empty, Panel } from "../../ui/kit";
import {
  countTable,
  deliveryLabel,
  euro,
  fieldName,
  GroupBars,
  groupTable,
  longest,
  nameOf,
  orderColumn,
  Tile,
  type Pick,
} from "./figure-kit";
import { showCell } from "./StatTableView";
import type { Input, View } from "./view-types";

const share = (n: number, of: number) => (of ? Math.round((n / of) * 1000) / 10 : null);

// ------------------------------------------------------------------ which part can stop a machine

export function risksView({ data, parts, show }: Input): View {
  const atRisk = parts.filter(isRisk);
  const risk: Pick = { title: t("stats.stock.risk"), has: isRisk, sort: byOrder, more: [orderColumn] };
  const steps = deliverySteps(parts);
  const machines = groupParts(atRisk, "machine");
  const series = [
    { key: "stock", label: t("stats.stock.with") },
    { key: "none", label: t("stats.stock.without") },
  ] as const;
  const days = t("stats.stock.days");
  const none = t("stats.stock.none");
  return {
    tables: [
      {
        key: "risks-steps",
        title: t("stats.stock.steps"),
        columns: [
          { label: t("listkpi.field.lead_time") },
          ...series.map((x) => ({ label: x.label, kind: "number" as const })),
        ],
        rows: steps.map((s, i) => [deliveryLabel(i), s.stock, s.none]),
      },
      groupTable("risks-machines", risk.title, t("listkpi.col.machine"), machines),
    ],
    first: risk,
    body: (
      <>
        <div className="kpi-row" data-testid="stats-tiles">
          <Tile
            id="risk"
            label={risk.title}
            value={showCell(atRisk.length)}
            sub={t("stats.stock.riskSub", { days: data.list.longDays, cost: euro(costOf(atRisk)) })}
            onClick={() => show(risk)}
          />
          <Tile
            id="no-stock"
            label={none}
            value={showCell(parts.filter((p) => !hasMinStock(p)).length)}
            sub={t("stats.stock.noneSub")}
            onClick={() => show({ title: none, has: (p) => !hasMinStock(p), sort: longest })}
          />
          <Tile
            id="days"
            label={days}
            value={showCell(averageDays(parts), "days")}
            sub={t("stats.stock.daysSub")}
            onClick={() => show({ title: days, has: (p) => p.days !== null, sort: longest })}
          />
        </div>
        <div className="dash-grid">
          <Panel title={t("stats.stock.steps")} icon="chart">
            <ColumnChart
              testId="stats-delivery"
              label={t("stats.stock.steps")}
              rowLabel={t("listkpi.field.lead_time")}
              series={series}
              rows={steps.map((values, i) => ({ label: deliveryLabel(i), values: { ...values } }))}
              onPick={(i) => show({ title: deliveryLabel(i), has: (p) => inStep(p, i), sort: longest })}
            />
          </Panel>
          <GroupBars
            testId="stats-risk-machines"
            title={t("stats.stock.machines")}
            groups={machines}
            value={(g) => g.parts}
            onPick={(g) =>
              show({
                title: `${risk.title}, ${nameOf(g.name)}`,
                has: (p) => isRisk(p) && inGroup(p, "machine", g.key),
                sort: byOrder,
                more: [orderColumn],
              })
            }
          />
        </div>
      </>
    ),
  };
}

// ------------------------------------------------------------------ how well do we work

const stepLabel = (s: Step) => t(`stats.step.${s}` as TextKey);
const isComplete = (p: ListPart) => !p.missing.length;

export function workView({ data, parts, f, today, show }: Input): View {
  const filter = { year: f.year, system: f.tests ? null : "P50" };
  const s = timePerPart(data.parts, data.quotes, data.runs, filter, today);
  const first = firstTry(data.runs, filter);
  const complete = parts.filter(isComplete).length;
  const missing = missingFields(parts);
  // a step nobody knows the times of is not "0 days"
  const steps = STEPS.flatMap((x) => {
    const value = s.all.steps[x];
    return value === null ? [] : [{ key: x, label: stepLabel(x), value }];
  });
  const noWay = <Empty icon="inbox" title={t("stats.none")} text={t("stats.work.noWay")} />;
  return {
    tables: [
      {
        key: "work-months",
        title: t("stats.work.table"),
        columns: [
          { label: t("stats.col.month") },
          { label: t("stats.col.parts"), kind: "number" },
          { label: t("stats.col.total"), kind: "days" },
          ...STEPS.map((x) => ({ label: stepLabel(x), kind: "days" as const })),
          { label: t("stats.col.slowest") },
        ],
        rows: s.months.map((m) => [
          m.month,
          m.parts,
          m.total,
          ...STEPS.map((x) => m.steps[x]),
          m.slowest ? stepLabel(m.slowest) : null,
        ]),
      },
      countTable(
        "work-missing",
        t("stats.work.missing"),
        t("listkpi.col.field"),
        missing.map((m) => ({ name: fieldName(m.field), count: m.count })),
      ),
    ],
    body: (
      <>
        <div className="kpi-row" data-testid="stats-tiles">
          <Tile
            id="lead"
            label={t("stats.work.lead")}
            value={showCell(s.all.total, "days")}
            sub={t("stats.work.leadSub", { count: s.all.parts })}
          />
          <Tile
            id="first"
            label={t("stats.work.first")}
            value={showCell(share(first.ok, first.count), "percent")}
            sub={t("stats.work.firstSub", { ...first })}
          />
          <Tile
            id="complete"
            label={t("stats.work.complete")}
            value={showCell(share(complete, parts.length), "percent")}
            sub={t("stats.work.completeSub", { ok: complete, count: parts.length })}
            onClick={() => show({ title: t("stats.work.incomplete"), has: (p) => !isComplete(p) })}
          />
        </div>
        <div className="dash-grid">
          <Panel title={t("stats.work.steps")} icon="hourglass">
            {steps.length ? (
              <>
                <BarList
                  testId="stats-time-steps"
                  label={t("stats.work.steps")}
                  wide
                  format={(v) => showCell(v, "days")}
                  rows={steps}
                />
                <p className="hint">{t("stats.work.hint")}</p>
              </>
            ) : (
              noWay
            )}
          </Panel>
          <Panel title={t("stats.work.missing")} icon="edit">
            <p className="hint group-sub">{t("stats.work.missingHint")}</p>
            <BarList
              testId="stats-missing"
              label={t("stats.work.missing")}
              wide
              onPick={(key) =>
                show({
                  title: t("stats.work.without", { field: fieldName(key) }),
                  has: (p) => (p.missing as string[]).includes(key),
                })
              }
              rows={missing.map((m) => ({ key: m.field, label: fieldName(m.field), value: m.count }))}
            />
          </Panel>
          {s.all.parts ? (
            <>
              <Panel title={t("stats.work.created")} icon="check">
                <ColumnChart
                  testId="stats-created"
                  label={t("stats.work.created")}
                  series={[{ key: "parts", label: t("stats.col.parts") }]}
                  rows={s.months.map((m) => ({ label: m.month, values: { parts: m.parts } }))}
                />
              </Panel>
              <Panel title={t("stats.work.trend")} icon="activity">
                <ColumnChart
                  testId="stats-time-trend"
                  label={t("stats.work.trend")}
                  series={[{ key: "days", label: t("stats.work.median") }]}
                  rows={s.months.map((m) => ({ label: m.month, values: { days: m.total ?? 0 } }))}
                />
              </Panel>
            </>
          ) : null}
        </div>
      </>
    ),
  };
}
