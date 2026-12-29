/**
 * The tabs of the dashboard below the filter (decision 128). Each one gets the same parts, already filtered, and says
 * which tables go to the Excel and which parts the table at the end shows first.
 */
import {
  priceComparison,
  STEPS,
  timePerPart,
  WAIT_LIMIT_DAYS,
  waitingTooLong,
  type Step,
} from "../../domain/analytics";
import {
  averagePrice,
  bySlowest,
  DELIVERY_STEPS,
  deliverySteps,
  hasLine,
  inStep,
  listOffers,
  partsFor,
  partsPerLine,
  periodsOf,
  perPeriodSum,
  quoteValues,
  supplierRows,
  type DashFilter,
} from "../../domain/dash-figures";
import {
  averageDays,
  costOf,
  groupParts,
  isLate,
  isMoqAbove,
  LONG_DELIVERY_DAYS,
  missingFields,
  stockOf,
  type ListPart,
} from "../../domain/list-stats";
import { t, type TextKey } from "../../i18n/t";
import type { StatData, StatTable } from "../../services/stats-service";
import { hrefFor } from "../../shell/routes";
import { BarList, ColumnChart } from "../../ui/charts";
import { Empty, Panel } from "../../ui/kit";
import { partLabel, statusLabel } from "../parts/part-format";
import {
  countTable,
  euro,
  fieldName,
  GROUP_COLUMNS,
  GroupBars,
  groupCells,
  groupTable,
  longest,
  PeriodChart,
  periodTable,
  showGroup,
  Tile,
  TopBars,
  type Pick,
  type Show,
} from "./figure-kit";
import { showCell, StatTableView } from "./StatTableView";

export type StatTab = "list" | "suppliers" | "parts" | "prices" | "time";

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

const ALL: Pick["has"] = () => true;
const system = (f: DashFilter) => ({ year: f.year, system: f.tests ? null : "P50" });
const per = (f: DashFilter, year: TextKey, month: TextKey) => t(f.year === null ? year : month);
const ones = (dates: readonly string[]) => dates.map((date) => ({ date, value: 1 }));
const costs = (parts: readonly ListPart[]) => parts.map((p) => ({ date: p.date, value: p.cost ?? 0 }));

function PartsTile({ parts, sub, show }: { parts: readonly ListPart[]; sub?: string; show: Show }) {
  return (
    <Tile
      id="parts"
      label={t("listkpi.tile.parts")}
      value={showCell(parts.length)}
      sub={sub}
      onClick={() => show({ title: t("listkpi.allParts"), has: ALL })}
    />
  );
}
function CostTile({ parts, show }: { parts: readonly ListPart[]; show: Show }) {
  const label = t("listkpi.tile.cost");
  return (
    <Tile
      id="cost"
      label={label}
      value={euro(costOf(parts))}
      sub={t("listkpi.tile.costSub")}
      onClick={() => show({ title: label, has: (p) => p.cost !== null })}
    />
  );
}
function DeliveryTiles({ parts, show }: { parts: readonly ListPart[]; show: Show }) {
  const late = t("listkpi.tile.late", { days: LONG_DELIVERY_DAYS });
  return (
    <>
      <Tile
        id="days"
        label={t("listkpi.tile.days")}
        value={showCell(averageDays(parts), "days")}
        onClick={() => show({ title: t("listkpi.tile.days"), has: (p) => p.days !== null, sort: longest })}
      />
      <Tile
        id="late"
        label={late}
        value={showCell(parts.filter(isLate).length)}
        sub={t("listkpi.tile.lateSub")}
        onClick={() => show({ title: late, has: isLate, sort: longest })}
      />
    </>
  );
}

function listView({ parts, f, show }: Input): View {
  const suppliers = groupParts(parts, "supplier");
  const machines = groupParts(parts, "machine");
  const types = groupParts(parts, "type");
  const missing = missingFields(parts);
  const periods = periodsOf(
    parts.map((p) => p.date),
    f.year,
  );
  const added = perPeriodSum(ones(parts.map((p) => p.date)), periods);
  const addedTitle = per(f, "listkpi.perYear", "listkpi.perMonth");
  const all = groupTable("list-suppliers", t("listkpi.suppliers"), t("stats.col.supplier"), suppliers);
  return {
    tables: [
      all,
      groupTable("list-machines", t("listkpi.machines"), t("listkpi.col.machine"), machines),
      groupTable("list-types", t("listkpi.types"), t("stats.col.type"), types),
      periodTable("list-added", addedTitle, periods, [{ label: t("stats.col.parts"), values: added }]),
      countTable(
        "list-missing",
        t("listkpi.missing"),
        t("listkpi.col.field"),
        missing.map((m) => ({ name: fieldName(m.field), count: m.count })),
      ),
    ],
    first: { title: t("listkpi.expensive"), has: ALL },
    body: (
      <>
        <div className="kpi-row" data-testid="stats-tiles">
          <PartsTile
            parts={parts}
            sub={t("listkpi.tile.partsSub", { count: suppliers.filter((g) => g.name).length })}
            show={show}
          />
          <CostTile parts={parts} show={show} />
          <Tile
            id="stock"
            label={t("listkpi.tile.stock")}
            value={euro(stockOf(parts))}
            sub={t("listkpi.tile.stockSub", { count: parts.filter((p) => p.stock !== null).length })}
            onClick={() =>
              show({
                title: t("listkpi.tile.stock"),
                has: (p) => p.stock !== null,
                sort: (a, b) => b.stock! - a.stock!,
              })
            }
          />
          <DeliveryTiles parts={parts} show={show} />
          <Tile
            id="moq"
            label={t("listkpi.tile.moq")}
            value={showCell(parts.filter(isMoqAbove).length)}
            sub={t("listkpi.tile.moqSub")}
            onClick={() => show({ title: t("listkpi.tile.moq"), has: isMoqAbove })}
          />
        </div>
        <div className="dash-grid">
          <GroupBars
            testId="stats-supplier-cost"
            title={t("listkpi.supplierCost")}
            groups={suppliers}
            value={(g) => g.cost}
            format={euro}
            onPick={showGroup(show, "supplier")}
          />
          <GroupBars
            testId="stats-supplier-parts"
            title={t("listkpi.supplierParts")}
            groups={suppliers}
            value={(g) => g.parts}
            onPick={showGroup(show, "supplier")}
          />
          <StatTableView
            table={all}
            wide
            hint={t("listkpi.clickHint")}
            onPick={(i) => showGroup(show, "supplier")(suppliers[i]!)}
          />
          <GroupBars
            testId="stats-machine-cost"
            title={t("listkpi.machineCost")}
            groups={machines}
            value={(g) => g.cost}
            format={euro}
            onPick={showGroup(show, "machine")}
          />
          <GroupBars
            testId="stats-type-cost"
            title={t("listkpi.typeCost")}
            groups={types}
            value={(g) => g.cost}
            format={euro}
            onPick={showGroup(show, "type")}
          />
          <PeriodChart
            testId="stats-added"
            title={addedTitle}
            periods={periods}
            series={[{ key: "count", label: t("stats.col.parts"), values: added }]}
          />
          <Panel title={t("listkpi.missing")} icon="edit">
            <p className="hint group-sub">{t("listkpi.missingHint")}</p>
            <BarList
              testId="stats-missing"
              label={t("listkpi.missing")}
              wide
              onPick={(key) =>
                show({
                  title: t("listkpi.without", { field: fieldName(key) }),
                  has: (p) => (p.missing as string[]).includes(key),
                })
              }
              rows={missing.map((m) => ({ key: m.field, label: fieldName(m.field), value: m.count }))}
            />
          </Panel>
        </div>
      </>
    ),
  };
}

function suppliersView({ data, parts, f, show }: Input): View {
  const { quotes } = quoteValues(data.quotes, data.lines, f.year);
  const every = partsFor(data.list.parts, { ...f, year: null });
  const rows = supplierRows(parts, quotes, { parts: every, quotes: data.quotes }, f.year);
  const withParts = rows.filter((r) => r.parts && r.name).length;
  const onlyQuotes = rows.filter((r) => !r.parts).length;
  const periods = periodsOf([...parts.map((p) => p.date), ...quotes.map((q) => q.date)], f.year);
  const series = [
    {
      key: "quotes",
      label: t("stats.col.quotes"),
      values: perPeriodSum(ones(quotes.map((q) => q.date)), periods),
    },
    {
      key: "parts",
      label: t("stats.col.parts"),
      values: perPeriodSum(ones(parts.map((p) => p.date)), periods),
    },
  ];
  const periodTitle = per(f, "stats.suppliers.years", "stats.suppliers.months");
  const table: StatTable = {
    key: "suppliers",
    title: t("listkpi.suppliers"),
    columns: [
      ...GROUP_COLUMNS(t("stats.col.supplier")),
      { label: t("stats.col.quotes"), kind: "number" },
      { label: t("stats.col.value"), kind: "eur" },
      { label: t("stats.col.since") },
      ...(f.year === null ? [] : [{ label: t("stats.col.new") }]),
    ],
    rows: rows.map((r) => [
      ...groupCells(r),
      r.quotes,
      r.quoted,
      r.since,
      ...(f.year === null ? [] : [r.isNew ? t("stats.yes") : null]),
    ]),
  };
  const pick = showGroup(show, "supplier");
  return {
    tables: [table, periodTable("suppliers-periods", periodTitle, periods, series)],
    body: (
      <>
        <div className="kpi-row" data-testid="stats-tiles">
          <Tile
            id="suppliers"
            label={t("stats.tab.suppliers")}
            value={showCell(withParts)}
            sub={
              onlyQuotes
                ? t("stats.suppliers.onlyQuotes", { count: onlyQuotes })
                : t("stats.suppliers.withParts")
            }
          />
          {f.year === null ? null : (
            <Tile
              id="new-suppliers"
              label={t("stats.suppliers.new", { year: f.year })}
              value={showCell(rows.filter((r) => r.isNew).length)}
            />
          )}
          <PartsTile parts={parts} show={show} />
          <CostTile parts={parts} show={show} />
          <DeliveryTiles parts={parts} show={show} />
          <Tile id="quotes" label={t("stats.col.quotes")} value={showCell(quotes.length)} />
        </div>
        <div className="dash-grid">
          <GroupBars
            testId="stats-suppliers-top"
            title={t("listkpi.supplierParts")}
            groups={rows}
            value={(g) => g.parts}
            onPick={pick}
          />
          <GroupBars
            testId="stats-supplier-cost"
            title={t("listkpi.supplierCost")}
            groups={rows}
            value={(g) => g.cost}
            format={euro}
            onPick={pick}
          />
          <StatTableView table={table} wide hint={t("stats.suppliers.hint")} onPick={(i) => pick(rows[i]!)} />
          <PeriodChart
            testId="stats-suppliers-months"
            title={periodTitle}
            periods={periods}
            series={series}
          />
          <DeliveryBars parts={parts} show={show} />
        </div>
      </>
    ),
  };
}

function DeliveryBars({ parts, show }: { parts: readonly ListPart[]; show: Show }) {
  return (
    <GroupBars
      testId="stats-supplier-days"
      title={t("stats.time.supplierDays")}
      groups={bySlowest(groupParts(parts, "supplier"))}
      value={(g) => g.days!}
      format={(v) => showCell(v, "days")}
      sum={false}
      onPick={showGroup(show, "supplier")}
    />
  );
}

function partsView({ parts, f, show }: Input): View {
  const types = groupParts(parts, "type").sort((a, b) => b.parts - a.parts);
  const periods = periodsOf(
    parts.map((p) => p.date),
    f.year,
  );
  const added = perPeriodSum(ones(parts.map((p) => p.date)), periods);
  const addedTitle = per(f, "listkpi.perYear", "listkpi.perMonth");
  const lines = partsPerLine(parts);
  const groups = (["supplier", "manufacturer", "machine"] as const).map((by) => ({
    by,
    title: t(`stats.parts.${by}`),
    rows: groupParts(parts, by).sort((a, b) => b.parts - a.parts),
  }));
  const count = (g: { name: string; parts: number }) => ({ name: g.name, count: g.parts });
  return {
    tables: [
      periodTable("parts-periods", addedTitle, periods, [{ label: t("stats.col.parts"), values: added }]),
      countTable("parts-types", t("stats.parts.types"), t("stats.col.type"), types.map(count)),
      ...groups.map((g) => countTable(`parts-${g.by}`, g.title, g.title, g.rows.map(count))),
      countTable("parts-lines", t("stats.parts.lines"), t("stats.col.line"), lines),
    ],
    body: (
      <>
        <div className="kpi-row" data-testid="stats-tiles">
          <PartsTile parts={parts} show={show} />
          {types.slice(0, 4).map((g) => (
            <Tile
              key={g.key}
              id={`type-${g.key || "none"}`}
              label={g.name || t("stats.parts.noType")}
              value={showCell(g.parts)}
              sub={t("stats.parts.share", { n: g.partsShare })}
              onClick={() => showGroup(show, "type")(g)}
            />
          ))}
        </div>
        <div className="dash-grid">
          <PeriodChart
            testId="stats-parts-months"
            title={addedTitle}
            periods={periods}
            series={[{ key: "count", label: t("stats.col.parts"), values: added }]}
          />
          <GroupBars
            testId="stats-parts-types"
            title={t("stats.parts.types")}
            groups={types}
            value={(g) => g.parts}
            onPick={showGroup(show, "type")}
          />
          {groups.map((g) => (
            <GroupBars
              key={g.by}
              testId={`stats-parts-${g.by}`}
              title={g.title}
              groups={g.rows}
              value={(x) => x.parts}
              onPick={showGroup(show, g.by)}
            />
          ))}
          <TopBars
            testId="stats-parts-lines"
            title={t("stats.parts.lines")}
            empty={t("stats.parts.linesHint")}
            rows={lines.map((l) => ({ key: l.name, label: l.name, value: l.count }))}
            onPick={(line) => show({ title: line, has: (p) => hasLine(p, line) })}
          />
        </div>
      </>
    ),
  };
}

function pricesView({ data, parts, f, show }: Input): View {
  const { quotes, withoutRate } = quoteValues(data.quotes, data.lines, f.year);
  const suppliers = groupParts(parts, "supplier");
  const highest: Pick = {
    title: t("stats.prices.highest"),
    has: (p) => p.each !== null,
    sort: (a, b) => b.each! - a.each!,
  };
  const top = parts.reduce<ListPart | null>((a, b) => ((b.each ?? 0) > (a?.each ?? 0) ? b : a), null);
  const none = parts.filter((p) => p.each === null).length;
  const periods = periodsOf([...parts.map((p) => p.date), ...quotes.map((q) => q.date)], f.year);
  const series = [
    {
      key: "cost",
      label: t("listkpi.col.cost"),
      values: perPeriodSum(costs(parts), periods),
      kind: "eur" as const,
    },
    {
      key: "quoted",
      label: t("stats.col.value"),
      values: perPeriodSum(quotes, periods),
      kind: "eur" as const,
    },
  ];
  const periodTitle = per(f, "stats.prices.years", "stats.prices.months");
  const offers = listOffers(data.list.parts.filter((p) => f.tests || !p.test));
  const same: StatTable = {
    key: "prices-same",
    title: t("stats.prices.same"),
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
    ],
    rows: priceComparison([...data.quotes, ...offers.quotes], [...data.lines, ...offers.lines]).map((p) => [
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
    ]),
  };
  return {
    tables: [
      groupTable("prices-suppliers", t("listkpi.supplierCost"), t("stats.col.supplier"), suppliers),
      periodTable("prices-periods", periodTitle, periods, series),
      same,
    ],
    first: highest,
    body: (
      <>
        <div className="kpi-row" data-testid="stats-tiles">
          <CostTile parts={parts} show={show} />
          <Tile
            id="average"
            label={t("stats.prices.average")}
            value={showCell(averagePrice(parts), "eur")}
            sub={t("stats.prices.averageSub")}
            onClick={() => show(highest)}
          />
          <Tile
            id="highest"
            label={t("stats.prices.top")}
            value={showCell(top?.each, "eur")}
            sub={top?.description}
            onClick={() => show(highest)}
          />
          <Tile
            id="no-price"
            label={t("stats.prices.none")}
            value={showCell(none)}
            sub={t("stats.prices.noneSub")}
            onClick={() => show({ title: t("stats.prices.none"), has: (p) => p.each === null })}
          />
          <Tile
            id="quoted"
            label={t("stats.col.value")}
            value={euro(quotes.reduce((n, q) => n + q.value, 0))}
            sub={t("stats.prices.quotes", { count: quotes.length })}
          />
        </div>
        <div className="dash-grid">
          <GroupBars
            testId="stats-supplier-cost"
            title={t("listkpi.supplierCost")}
            groups={suppliers}
            value={(g) => g.cost}
            format={euro}
            onPick={showGroup(show, "supplier")}
          />
          <PeriodChart
            testId="stats-prices-months"
            title={periodTitle}
            periods={periods}
            series={series}
            hint={withoutRate ? t("stats.prices.noRate", { count: withoutRate }) : undefined}
          />
          <StatTableView table={same} hint={t("stats.prices.sameHint")} wide />
        </div>
      </>
    ),
  };
}

const stepLabel = (s: Step) => t(`stats.step.${s}` as TextKey);
const deliveryLabel = (i: number) => {
  const [from, to] = DELIVERY_STEPS[i]!;
  return to === Infinity ? t("stats.time.over", { from: from - 1 }) : t("stats.time.range", { from, to });
};

function timeView({ data, parts, f, today, show }: Input): View {
  const s = timePerPart(data.parts, data.quotes, data.runs, system(f), today);
  const late = waitingTooLong(data.parts, system(f), today);
  const delivery = deliverySteps(parts);
  // a step nobody knows the times of is not "0 days"
  const steps = STEPS.flatMap((x) => {
    const value = s.all.steps[x];
    return value === null ? [] : [{ key: x, label: stepLabel(x), value }];
  });
  const months: StatTable = {
    key: "time-months",
    title: t("stats.time.table"),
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
  };
  const waiting: StatTable = {
    key: "time-waiting",
    title: t("stats.time.waiting", { days: WAIT_LIMIT_DAYS }),
    columns: [
      { label: t("dash.col.part") },
      { label: t("dash.col.status") },
      { label: t("dash.col.days"), kind: "days" },
      { label: t("dash.col.missing") },
    ],
    rows: late.map((w) => [partLabel(w), statusLabel(w.status), w.days, w.missing.join(", ")]),
    links: late.map((w) => hrefFor("parts", w.id)),
  };
  const suppliers = bySlowest(groupParts(parts, "supplier"));
  return {
    tables: [
      groupTable("time-suppliers", t("stats.time.supplierDays"), t("stats.col.supplier"), suppliers),
      countTable(
        "time-delivery",
        t("stats.time.delivery"),
        t("listkpi.field.lead_time"),
        delivery.map((n, i) => ({ name: deliveryLabel(i), count: n })),
      ),
      months,
      waiting,
    ],
    body: (
      <>
        <div className="kpi-row" data-testid="stats-tiles">
          <DeliveryTiles parts={parts} show={show} />
          <Tile
            id="lead"
            label={t("dash.kpi.lead")}
            value={showCell(s.all.total, "days")}
            sub={t("dash.kpi.leadSub", { count: s.all.parts })}
          />
          <Tile
            id="slowest"
            label={t("stats.col.slowest")}
            value={s.all.slowest ? showCell(s.all.steps[s.all.slowest], "days") : t("common.dash")}
            sub={s.all.slowest ? stepLabel(s.all.slowest) : undefined}
          />
          <Tile
            id="waiting"
            label={t("stats.time.late")}
            value={showCell(late.length)}
            sub={t("stats.time.lateSub", { days: WAIT_LIMIT_DAYS })}
          />
        </div>
        <div className="dash-grid">
          <DeliveryBars parts={parts} show={show} />
          <Panel title={t("stats.time.delivery")} icon="chart">
            <BarList
              testId="stats-delivery"
              label={t("stats.time.delivery")}
              wide
              onPick={(key) =>
                show({ title: deliveryLabel(Number(key)), has: (p) => inStep(p, Number(key)), sort: longest })
              }
              rows={delivery.map((value, i) => ({ key: String(i), label: deliveryLabel(i), value }))}
            />
          </Panel>
          <Panel title={t("stats.time.trend")} icon="activity">
            {s.all.parts ? (
              <ColumnChart
                testId="stats-time-trend"
                label={t("stats.time.trend")}
                series={[{ key: "days", label: t("stats.time.median") }]}
                rows={s.months.map((m) => ({ label: m.month, values: { days: m.total ?? 0 } }))}
              />
            ) : (
              <Empty icon="inbox" title={t("stats.none")} text={t("stats.time.noWay")} />
            )}
          </Panel>
          <Panel title={t("stats.time.steps")} icon="hourglass">
            {steps.length ? (
              <>
                <BarList
                  testId="stats-time-steps"
                  label={t("stats.time.steps")}
                  wide
                  format={(v) => showCell(v, "days")}
                  rows={steps}
                />
                <p className="hint">{t("stats.time.hint")}</p>
              </>
            ) : (
              <Empty icon="inbox" title={t("stats.none")} text={t("stats.time.noWay")} />
            )}
          </Panel>
          {s.all.parts ? <StatTableView table={months} wide /> : null}
          <StatTableView table={waiting} wide />
        </div>
      </>
    ),
  };
}

export const VIEWS: Record<StatTab, (input: Input) => View> = {
  list: listView,
  suppliers: suppliersView,
  parts: partsView,
  prices: pricesView,
  time: timeView,
};
