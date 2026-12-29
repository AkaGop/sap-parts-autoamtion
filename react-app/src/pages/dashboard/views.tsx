/**
 * The tabs of the dashboard below the filter (decisions 128 and 129). Each one answers its own question and gets the same
 * parts, already filtered. A figure has one home: it is on one tab only (tests/unit/list-tab.test.tsx checks it).
 */
import { firstTry, priceComparison, STEPS, timePerPart, type Step } from "../../domain/analytics";
import {
  bySlowest,
  DELIVERY_STEPS,
  deliverySteps,
  hasLine,
  inPeriod,
  inStep,
  listOffers,
  MAIN_SHARE,
  mainCostParts,
  partsFor,
  perLine,
  periodsOf,
  perPeriodSum,
  quoteValues,
  supplierRows,
  type DashFilter,
} from "../../domain/dash-figures";
import {
  averageDays,
  byCost,
  costOf,
  groupParts,
  hasMinStock,
  inGroup,
  isRisk,
  LONG_DELIVERY_DAYS,
  missingFields,
  stockOf,
  type ListPart,
} from "../../domain/list-stats";
import { t, type TextKey } from "../../i18n/t";
import type { StatData, StatTable } from "../../services/stats-service";
import { BarList, ColumnChart } from "../../ui/charts";
import { Empty, Panel } from "../../ui/kit";
import {
  countTable,
  euro,
  fieldName,
  GroupBars,
  groupTable,
  longest,
  nameOf,
  partName,
  PeriodChart,
  periodTable,
  showGroup,
  Tile,
  TopBars,
  type Pick,
  type Show,
} from "./figure-kit";
import { showCell, StatTableView } from "./StatTableView";

export type StatTab = "list" | "suppliers" | "stock" | "savings" | "work";

interface Input {
  data: StatData;
  /** the parts of the filter */
  parts: ListPart[];
  f: DashFilter;
  today: Date;
  show: Show;
}
export interface View {
  tables: StatTable[];
  /** parts shown before a click; none = no table yet */
  first?: Pick;
  body: React.ReactNode;
}

const share = (n: number, of: number) => (of ? Math.round((n / of) * 1000) / 10 : null);

// ------------------------------------------------------------------ what do we have, and what is it worth

function listView({ parts, f, show }: Input): View {
  const machines = groupParts(parts, "machine");
  const lines = perLine(parts);
  const ids = new Set(mainCostParts(parts).map((p) => p.id));
  const main: Pick = { title: t("stats.list.main"), has: (p) => ids.has(p.id) };
  const periods = periodsOf(
    parts.map((p) => p.date),
    f.year,
  );
  const added = perPeriodSum(
    parts.map((p) => ({ date: p.date, value: p.cost ?? 0 })),
    periods,
  );
  const addedTitle = t(f.year === null ? "stats.list.years" : "stats.list.months");
  const cost = t("stats.list.cost");
  const lineTable: StatTable = {
    key: "list-lines",
    title: t("stats.list.lines"),
    columns: [
      { label: t("stats.col.line") },
      { label: t("stats.col.parts"), kind: "number" },
      { label: t("listkpi.col.cost"), kind: "eur" },
    ],
    rows: lines.map((l) => [l.name, l.parts, l.cost]),
  };
  return {
    tables: [
      groupTable("list-machines", t("stats.list.machines"), t("listkpi.col.machine"), machines),
      periodTable("list-added", addedTitle, periods, [
        { label: t("listkpi.col.cost"), values: added, kind: "eur" },
      ]),
      ...(lines.length ? [lineTable] : []),
    ],
    first: main,
    body: (
      <>
        <div className="kpi-row" data-testid="stats-tiles">
          <Tile
            id="parts"
            label={t("stats.list.parts")}
            value={showCell(parts.length)}
            onClick={() => show({ title: t("listkpi.allParts"), has: () => true })}
          />
          <Tile
            id="cost"
            label={cost}
            value={euro(costOf(parts))}
            sub={t("stats.list.costSub")}
            onClick={() => show({ title: cost, has: (p) => p.cost !== null })}
          />
          <Tile
            id="main"
            label={main.title}
            value={showCell(ids.size)}
            sub={t("stats.list.mainSub", { share: MAIN_SHARE })}
            onClick={() => show(main)}
          />
        </div>
        <div className="dash-grid">
          <GroupBars
            testId="stats-machine-cost"
            title={t("stats.list.machines")}
            groups={machines}
            value={(g) => g.cost}
            format={euro}
            onPick={showGroup(show, "machine")}
          />
          <PeriodChart
            testId="stats-added"
            title={addedTitle}
            periods={periods}
            values={added}
            label={t("listkpi.col.cost")}
            onPick={(period) =>
              show({ title: t("stats.list.added", { period }), has: (p) => inPeriod(p, period) })
            }
          />
          {lines.length ? (
            <TopBars
              testId="stats-lines"
              title={lineTable.title}
              hint={t("stats.list.linesHint")}
              format={euro}
              rows={lines.map((l) => ({ key: l.name, label: l.name, value: l.cost }))}
              onPick={(line) => show({ title: line, has: (p) => hasLine(p, line) })}
            />
          ) : null}
        </div>
      </>
    ),
  };
}

// ------------------------------------------------------------------ who do we depend on

function suppliersView({ data, parts, f, show }: Input): View {
  const { quotes, withoutRate } = quoteValues(data.quotes, data.lines, f.year);
  const rows = supplierRows(parts, quotes, {
    parts: partsFor(data.list.parts, { ...f, year: null }),
    quotes: data.quotes,
  });
  const named = rows.filter((r) => r.name);
  const withParts = named.filter((r) => r.parts);
  const onlyQuotes = named.length - withParts.length;
  const biggest = withParts.find((r) => r.cost);
  const slowest = bySlowest(withParts)[0];
  const pick = showGroup(show, "supplier");
  const table: StatTable = {
    key: "suppliers",
    title: t("stats.suppliers.table"),
    columns: [
      { label: t("stats.col.supplier") },
      { label: t("stats.col.machines") },
      { label: t("listkpi.col.days"), kind: "days" },
      { label: t("stats.col.longest"), kind: "days" },
      { label: t("stats.col.averagePrice"), kind: "eur" },
      { label: t("stats.col.quotes"), kind: "number" },
      { label: t("stats.col.value"), kind: "eur" },
      { label: t("stats.col.since") },
    ],
    rows: rows.map((r) => [
      nameOf(r.name),
      r.machines.join(", "),
      r.days,
      r.longest,
      r.averagePrice,
      r.quotes,
      r.quoted,
      r.since,
    ]),
  };
  return {
    tables: [groupTable("suppliers-costs", t("stats.suppliers.cost"), t("stats.col.supplier"), rows), table],
    body: (
      <>
        <div className="kpi-row" data-testid="stats-tiles">
          <Tile
            id="suppliers"
            label={t("stats.suppliers.count")}
            value={showCell(withParts.length)}
            sub={onlyQuotes ? t("stats.suppliers.onlyQuotes", { count: onlyQuotes }) : undefined}
          />
          <Tile
            id="biggest"
            label={t("stats.suppliers.biggest")}
            value={showCell(biggest?.costShare, "percent")}
            sub={biggest ? t("stats.suppliers.biggestSub", { name: biggest.name }) : undefined}
            onClick={biggest && (() => pick(biggest))}
          />
          <Tile
            id="slowest"
            label={t("stats.suppliers.slowest")}
            value={showCell(slowest?.days, "days")}
            sub={slowest ? t("stats.suppliers.slowestSub", { name: slowest.name }) : undefined}
            onClick={
              slowest &&
              (() =>
                show({
                  title: slowest.name,
                  has: (p) => inGroup(p, "supplier", slowest.key),
                  sort: longest,
                }))
            }
          />
        </div>
        <div className="dash-grid">
          <GroupBars
            testId="stats-supplier-cost"
            title={t("stats.suppliers.cost")}
            groups={rows}
            value={(g) => g.cost}
            format={euro}
            onPick={pick}
          />
          <GroupBars
            testId="stats-supplier-parts"
            title={t("stats.suppliers.parts")}
            groups={rows}
            value={(g) => g.parts}
            onPick={pick}
          />
          <StatTableView
            table={table}
            wide
            hint={[
              t("stats.suppliers.hint"),
              withoutRate ? t("stats.suppliers.noRate", { count: withoutRate }) : "",
            ].join(" ")}
            onPick={(i) => pick(rows[i]!)}
          />
        </div>
      </>
    ),
  };
}

// ------------------------------------------------------------------ which part can stop a machine

const deliveryLabel = (i: number) => {
  const [from, to] = DELIVERY_STEPS[i]!;
  return to === Infinity ? t("stats.stock.over", { from: from - 1 }) : t("stats.stock.range", { from, to });
};

function stockView({ parts, show }: Input): View {
  const atRisk = parts.filter(isRisk);
  const risk: Pick = { title: t("stats.stock.risk"), has: isRisk, sort: longest };
  const steps = deliverySteps(parts);
  const machines = groupParts(atRisk, "machine");
  const stocked = parts.filter((p) => p.stock).sort((a, b) => b.stock! - a.stock!);
  const stock = t("stats.stock.value");
  const series = [
    { key: "stock", label: t("stats.stock.with") },
    { key: "none", label: t("stats.stock.without") },
  ] as const;
  const days = t("stats.stock.days");
  const none = t("stats.stock.none");
  return {
    tables: [
      {
        key: "stock-steps",
        title: t("stats.stock.steps"),
        columns: [
          { label: t("listkpi.field.lead_time") },
          ...series.map((x) => ({ label: x.label, kind: "number" as const })),
        ],
        rows: steps.map((s, i) => [deliveryLabel(i), s.stock, s.none]),
      },
      groupTable("stock-machines", risk.title, t("listkpi.col.machine"), machines),
      {
        key: "stock-value",
        title: t("stats.stock.top"),
        columns: [
          { label: t("listkpi.col.part") },
          { label: t("stats.col.supplier") },
          { label: t("listkpi.field.min_stock"), kind: "number" },
          { label: t("listkpi.col.stock"), kind: "eur" },
        ],
        rows: stocked.map((p) => [partName(p), p.supplier, p.minStock, p.stock]),
      },
    ],
    first: risk,
    body: (
      <>
        <div className="kpi-row" data-testid="stats-tiles">
          <Tile
            id="risk"
            label={risk.title}
            value={showCell(atRisk.length)}
            sub={t("stats.stock.riskSub", { days: LONG_DELIVERY_DAYS, cost: euro(costOf(atRisk)) })}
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
            id="stock"
            label={stock}
            value={euro(stockOf(parts))}
            sub={t("stats.stock.valueSub", { count: stocked.length })}
            onClick={() => show({ title: stock, has: (p) => !!p.stock, sort: (a, b) => b.stock! - a.stock! })}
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
                sort: longest,
              })
            }
          />
          <TopBars
            testId="stats-stock-value"
            title={t("stats.stock.top")}
            format={euro}
            rows={stocked.map((p) => ({ key: p.id, label: partName(p), value: p.stock! }))}
            onPick={(id) => {
              const part = stocked.find((p) => p.id === id)!;
              show({ title: partName(part), has: (p) => p.id === id });
            }}
          />
        </div>
      </>
    ),
  };
}

// ------------------------------------------------------------------ where can we save money

function savingsView({ data, parts, f, show }: Input): View {
  const extra = parts.filter((p) => p.extra).sort((a, b) => b.extra! - a.extra! || byCost(a, b));
  const sum = extra.reduce((n, p) => n + p.extra!, 0);
  const moq: Pick = {
    title: t("stats.savings.moqParts"),
    has: (p) => !!p.extra,
    sort: (a, b) => b.extra! - a.extra!,
  };
  const offers = listOffers(partsFor(data.list.parts, { ...f, year: null }));
  const prices = priceComparison([...data.quotes, ...offers.quotes], [...data.lines, ...offers.lines]);
  const different = prices.filter((p) => p.spread);
  const saving = different.reduce((n, p) => n + p.saving, 0);
  const table: StatTable = {
    key: "savings-prices",
    title: t("stats.savings.table"),
    columns: [
      { label: t("stats.col.partNo") },
      { label: t("stats.col.description") },
      { label: t("stats.col.offers"), kind: "number" },
      { label: t("stats.col.lowest"), kind: "eur" },
      { label: t("stats.col.lowestBy") },
      { label: t("stats.col.highest"), kind: "eur" },
      { label: t("stats.col.highestBy") },
      { label: t("stats.col.spread"), kind: "percent" },
      { label: t("stats.col.latest"), kind: "eur" },
      { label: t("stats.col.latestAt") },
      { label: t("stats.col.change"), kind: "percent" },
      { label: t("stats.col.saving"), kind: "eur" },
    ],
    rows: prices.map((p) => [
      p.mfr_part_no,
      p.description,
      p.offers,
      p.lowest,
      p.lowestBy,
      p.highest,
      p.highestBy,
      p.spread,
      p.latest,
      p.latestAt,
      p.change,
      p.saving,
    ]),
  };
  return {
    tables: [
      {
        key: "savings-moq",
        title: t("stats.savings.moq"),
        columns: [
          { label: t("listkpi.col.part") },
          { label: t("stats.col.supplier") },
          { label: t("listkpi.col.qty"), kind: "number" },
          { label: t("listkpi.col.moq"), kind: "number" },
          { label: t("stats.col.extra"), kind: "eur" },
        ],
        rows: extra.map((p) => [partName(p), p.supplier, p.quantity, p.moq, p.extra]),
      },
      table,
    ],
    first: moq,
    body: (
      <>
        <div className="kpi-row" data-testid="stats-tiles">
          <Tile
            id="moq"
            label={t("stats.savings.moq")}
            value={euro(sum)}
            sub={t("stats.savings.moqSub", { count: extra.length })}
            onClick={() => show(moq)}
          />
          <Tile
            id="same"
            label={t("stats.savings.same")}
            value={showCell(different.length)}
            sub={
              prices.length
                ? t("stats.savings.sameSub", { saving: euro(saving) })
                : t("stats.savings.sameNone")
            }
          />
          <Tile
            id="up"
            label={t("stats.savings.up")}
            value={showCell(prices.filter((p) => (p.change ?? 0) > 0).length)}
            sub={t("stats.savings.upSub")}
          />
        </div>
        <div className="dash-grid">
          <TopBars
            testId="stats-moq-parts"
            title={moq.title}
            format={euro}
            rows={extra.map((p) => ({ key: p.id, label: partName(p), value: p.extra! }))}
            onPick={(id) => {
              const part = extra.find((p) => p.id === id)!;
              show({ title: partName(part), has: (p) => p.id === id });
            }}
          />
          <StatTableView table={table} hint={t("stats.savings.hint")} wide />
        </div>
      </>
    ),
  };
}

// ------------------------------------------------------------------ how well do we work

const stepLabel = (s: Step) => t(`stats.step.${s}` as TextKey);
const isComplete = (p: ListPart) => !p.missing.length;

function workView({ data, parts, f, today, show }: Input): View {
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

export const VIEWS: Record<StatTab, (input: Input) => View> = {
  list: listView,
  suppliers: suppliersView,
  stock: stockView,
  savings: savingsView,
  work: workView,
};
