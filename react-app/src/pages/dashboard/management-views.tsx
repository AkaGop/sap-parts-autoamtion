/** Dashboard, the tabs for management (decision 130): are we safe, what is it worth, who do we depend on. */
import { priceComparison } from "../../domain/analytics";
import {
  bySlowest,
  canCompare,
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
} from "../../domain/dash-figures";
import {
  byCost,
  costOf,
  groupParts,
  inGroup,
  isLate,
  isRisk,
  stockOf,
  type ListPart,
} from "../../domain/list-stats";
import {
  byOrder,
  cheapRisks,
  isQuick,
  managementKpis,
  mustWait,
  QUICK_DAYS,
  stateOf,
  stockPerStep,
  targetsOf,
  waitPerMachine,
  type KpiKey,
  type KpiState,
} from "../../domain/management";
import { lastStop } from "../../domain/missing-part";
import { t } from "../../i18n/t";
import type { StatTable } from "../../services/stats-service";
import { hrefFor } from "../../shell/routes";
import { ColumnChart } from "../../ui/charts";
import { Panel } from "../../ui/kit";
import {
  deliveryLabel,
  euro,
  GroupBars,
  groupTable,
  longest,
  makerColumns,
  nameOf,
  orderColumn,
  partName,
  PeriodChart,
  periodTable,
  showGroup,
  stockColumn,
  Tile,
  TopBars,
  type Pick,
} from "./figure-kit";
import { showCell, StatTableView } from "./StatTableView";
import type { Input, View } from "./view-types";

// ------------------------------------------------------------------ are we safe, is the money in the right place

const SHOW_KPI: Record<KpiKey, (v: number) => string> = {
  covered: (v) => showCell(v, "percent"),
  wait: (v) => showCell(v, "days"),
  close: euro,
  quick: (v) => showCell(v, "percent"),
};
const byStock = (a: ListPart, b: ListPart) => (b.stock ?? 0) - (a.stock ?? 0);
const KPIS = ["covered", "wait", "close", "quick"] as const;

export function summaryView({ data, parts, today, before, show }: Input): View {
  const { longDays } = data.list;
  const now = managementKpis(parts);
  const targets = targetsOf(longDays);
  const late = parts.filter(isLate);
  const risks = parts.filter(isRisk);
  const noPrice = risks.filter((p) => p.order === null).length;
  const cheap = cheapRisks(parts);
  const worst = parts.filter(mustWait).sort(longest)[0];
  const quick = parts.filter(isQuick);
  const machines = waitPerMachine(parts);
  const steps = stockPerStep(parts);
  const stop = lastStop(data.missing, today.toISOString().slice(0, 10));
  const since = t("stats.sum.since");
  const noDays = stockOf(parts.filter((p) => p.days === null));
  const label = (key: KpiKey) => t(`stats.sum.${key}`);
  const text = (key: KpiKey, v: number | null | undefined) =>
    v === null || v === undefined ? t("common.dash") : SHOW_KPI[key](v);
  // without a price nobody knows what an open risk costs: it is not closed
  const states = Object.fromEntries(
    KPIS.map((k) => [
      k,
      k === "close" && risks.length && !now.close ? "watch" : stateOf(k, now[k], longDays),
    ]),
  ) as Record<KpiKey, KpiState | null>;
  const goal = (key: KpiKey) =>
    [
      t(targets[key].up ? "stats.sum.atLeast" : "stats.sum.atMost", {
        value: SHOW_KPI[key](targets[key].target),
      }),
      before ? t("stats.sum.before", { day: before.day, value: text(key, before.values[key]) }) : "",
    ]
      .filter(Boolean)
      .join(" \u00b7 ");
  const details: Record<KpiKey, { sub?: string; pick: Pick }> = {
    covered: {
      sub: t("stats.sum.coveredSub", {
        ok: late.length - risks.length,
        count: late.length,
        days: longDays,
      }),
      pick: { title: t("stats.sum.lateParts", { days: longDays }), has: isLate, sort: longest },
    },
    wait: {
      sub: worst && t("stats.sum.waitSub", { part: partName(worst), machine: nameOf(worst.machine) }),
      pick: { title: t("stats.sum.waitParts"), has: mustWait, sort: longest },
    },
    close: {
      sub: [
        t("stats.sum.closeSub", { count: risks.length }),
        cheap.count
          ? t("stats.sum.cheap", { count: cheap.count, all: risks.length, cost: euro(cheap.cost) })
          : "",
        noPrice ? t("stats.sum.noPrice", { count: noPrice }) : "",
      ]
        .filter(Boolean)
        .join(" "),
      pick: { title: t("stats.sum.closeParts"), has: isRisk, sort: byOrder, more: [orderColumn] },
    },
    quick: {
      sub: t("stats.sum.quickSub", {
        cost: euro(stockOf(quick)),
        all: euro(stockOf(parts)),
        days: QUICK_DAYS,
      }),
      pick: {
        title: t("stats.sum.quickParts", { days: QUICK_DAYS }),
        has: (p) => isQuick(p) && !!p.stock,
        sort: byStock,
        more: [stockColumn],
      },
    },
  };
  return {
    tables: [
      {
        key: "summary-kpis",
        title: t("stats.tab.summary"),
        columns: [
          { label: t("stats.col.kpi") },
          { label: t("stats.col.today") },
          { label: t("stats.col.target") },
          { label: t("stats.col.state") },
          { label: t("stats.col.before") },
        ],
        rows: KPIS.map((k) => [
          label(k),
          text(k, now[k]),
          SHOW_KPI[k](targets[k].target),
          states[k] && t(`stats.state.${states[k]}`),
          before && text(k, before.values[k]),
        ]).concat([[since, stop ? showCell(stop.days, "days") : t("common.dash"), null, null, null]]),
      },
      {
        key: "summary-wait",
        title: t("stats.sum.machines"),
        columns: [
          { label: t("listkpi.col.machine") },
          { label: t("stats.col.longest"), kind: "days" },
          { label: t("stats.col.parts"), kind: "number" },
        ],
        rows: machines.map((m) => [nameOf(m.name), m.wait, m.parts]),
      },
      {
        key: "summary-steps",
        title: t("stats.sum.steps"),
        columns: [{ label: t("listkpi.field.lead_time") }, { label: t("listkpi.col.stock"), kind: "eur" }],
        rows: steps.map((v, i) => [deliveryLabel(i), v]),
      },
    ],
    body: (
      <>
        <div className="kpi-row" data-testid="stats-tiles">
          {KPIS.map((k) => (
            <Tile
              key={k}
              id={k}
              label={label(k)}
              value={text(k, now[k])}
              sub={details[k].sub}
              goal={goal(k)}
              state={states[k]}
              onClick={() => show(details[k].pick)}
            />
          ))}
          <Tile
            id="since"
            label={since}
            value={showCell(stop?.days, "days")}
            sub={
              stop
                ? t("stats.sum.sinceSub", {
                    part: stop.case.name,
                    machine: stop.case.machine,
                    hours: stop.case.hours,
                  })
                : t("stats.sum.sinceNone")
            }
            onClick={() => (window.location.hash = hrefFor("dashboard", "missing"))}
          />
        </div>
        <p className="hint stats-notes">
          {t("stats.sum.hint")} {before ? null : t("stats.sum.noBefore")}
        </p>
        <div className="dash-grid">
          <TopBars
            testId="stats-wait-machines"
            title={t("stats.sum.machines")}
            hint={t("stats.sum.machinesHint")}
            format={(v) => showCell(v, "days")}
            restWithoutSum
            rows={machines.map((m) => ({ key: m.key, label: nameOf(m.name), value: m.wait }))}
            onPick={(key) =>
              show({
                title: `${t("stats.sum.waitParts")}, ${nameOf(machines.find((m) => m.key === key)!.name)}`,
                has: (p) => mustWait(p) && inGroup(p, "machine", key),
                sort: longest,
              })
            }
          />
          <Panel title={t("stats.sum.steps")} icon="chart">
            <p className="hint group-sub">
              {t("stats.sum.stepsHint")} {noDays ? t("stats.sum.noDays", { cost: euro(noDays) }) : null}
            </p>
            <ColumnChart
              testId="stats-stock-steps"
              label={t("stats.sum.steps")}
              rowLabel={t("listkpi.field.lead_time")}
              series={[{ key: "stock", label: t("listkpi.col.stock") }]}
              rows={steps.map((v, i) => ({ label: deliveryLabel(i), values: { stock: Math.round(v) } }))}
              onPick={(i) =>
                show({
                  title: deliveryLabel(i),
                  has: (p) => inStep(p, i) && !!p.stock,
                  sort: byStock,
                  more: [stockColumn],
                })
              }
            />
          </Panel>
        </div>
      </>
    ),
  };
}

// ------------------------------------------------------------------ what is it worth, and where can we save

export function moneyView({ data, parts, f, show }: Input): View {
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
    key: "money-lines",
    title: t("stats.list.lines"),
    columns: [
      { label: t("stats.col.line") },
      { label: t("stats.col.parts"), kind: "number" },
      { label: t("listkpi.col.cost"), kind: "eur" },
    ],
    rows: lines.map((l) => [l.name, l.parts, l.cost]),
  };
  const stocked = parts.filter((p) => p.stock).sort(byStock);
  const stock = t("stats.stock.value");
  const one = (id: string) =>
    show({ title: partName(parts.find((p) => p.id === id)!), has: (p) => p.id === id });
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
    key: "money-prices",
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
      groupTable("money-machines", t("stats.list.machines"), t("listkpi.col.machine"), machines),
      periodTable("money-added", addedTitle, periods, [
        { label: t("listkpi.col.cost"), values: added, kind: "eur" },
      ]),
      ...(lines.length ? [lineTable] : []),
      {
        key: "money-stock",
        title: t("stats.stock.top"),
        columns: [
          { label: t("listkpi.col.part") },
          { label: t("stats.col.supplier") },
          { label: t("listkpi.field.min_stock"), kind: "number" },
          { label: t("listkpi.col.stock"), kind: "eur" },
        ],
        rows: stocked.map((p) => [partName(p), p.supplier, p.minStock, p.stock]),
      },
      {
        key: "money-moq",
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
          <Tile
            id="stock"
            label={stock}
            value={euro(stockOf(parts))}
            sub={t("stats.stock.valueSub", { count: stocked.length })}
            onClick={() => show({ title: stock, has: (p) => !!p.stock, sort: byStock, more: [stockColumn] })}
          />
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
          <TopBars
            testId="stats-stock-value"
            title={t("stats.stock.top")}
            format={euro}
            rows={stocked.map((p) => ({ key: p.id, label: partName(p), value: p.stock! }))}
            onPick={one}
          />
          <TopBars
            testId="stats-moq-parts"
            title={moq.title}
            format={euro}
            rows={extra.map((p) => ({ key: p.id, label: partName(p), value: p.extra! }))}
            onPick={one}
          />
          <StatTableView table={table} hint={t("stats.savings.hint")} wide />
        </div>
      </>
    ),
  };
}

// ------------------------------------------------------------------ who do we depend on

export function suppliersView({ data, parts, f, show }: Input): View {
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
  const second = parts.filter(canCompare);
  const compare = t("stats.suppliers.second");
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
          <Tile
            id="second"
            label={compare}
            value={showCell(second.length)}
            sub={t("stats.suppliers.secondSub", { cost: euro(costOf(second)) })}
            onClick={() => show({ title: compare, has: canCompare, more: makerColumns })}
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
