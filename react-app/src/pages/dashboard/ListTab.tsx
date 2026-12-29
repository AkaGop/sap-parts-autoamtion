/**
 * All spare parts (decision 127): costs, parts and delivery time per supplier, stock, missing data. The figures come
 * from the master list: the list people loaded and every part created in SAP. A click on a figure shows its parts.
 */
import { useMemo, useRef, useState } from "react";
import { useApp } from "../../app/AppContext";
import {
  averageDays,
  byCost,
  costOf,
  groupParts,
  inGroup,
  isLate,
  isMoqAbove,
  listYears,
  LONG_DELIVERY_DAYS,
  missingFields,
  newParts,
  stockOf,
  type ListGroup,
  type ListPart,
  type ListParts,
} from "../../domain/list-stats";
import { t, type TextKey } from "../../i18n/t";
import { XLSX_MIME } from "../../services/sap-export-service";
import { exportStats, loadListParts, type StatTable } from "../../services/stats-service";
import { hrefFor } from "../../shell/routes";
import { BarList, ColumnChart } from "../../ui/charts";
import { downloadBlob } from "../../ui/download";
import { Icon } from "../../ui/Icon";
import { Empty, Panel } from "../../ui/kit";
import { useToast } from "../../ui/Toasts";
import { errorText, LoadFailed, useLoad } from "../../ui/useLoad";
import { ListLoad } from "../masterlist/ListLoad";
import { showCell, StatTableView } from "./StatTableView";

const TOP = 8;
/** parts shown behind a figure; the Excel has all of them */
const PARTS_SHOWN = 100;

/** Which parts the table at the end shows. */
interface Pick {
  title: string;
  has: (p: ListPart) => boolean;
  sort?: (a: ListPart, b: ListPart) => number;
}
const LONGEST = (a: ListPart, b: ListPart) => (b.days ?? -1) - (a.days ?? -1);

const euro = (v: number) => Math.round(v).toLocaleString("en-GB");
const nameOf = (s: string) => s || t("stats.notFilled");
const fieldName = (f: string) => t(`listkpi.field.${f}` as TextKey);

export function ListTab() {
  const { ds, can } = useApp();
  const load = useLoad<ListParts>(() => loadListParts(ds), [ds]);
  const [loading, setLoading] = useState(false);
  const open = can("masterlist.edit") ? (
    <button type="button" className="btn btn-primary" onClick={() => setLoading(true)}>
      <Icon name="upload" size={14} />
      {t("listload.open")}
    </button>
  ) : null;
  return (
    <>
      {loading ? <ListLoad onClose={() => setLoading(false)} onLoaded={load.retry} /> : null}
      {load.error ? (
        <LoadFailed error={load.error} retry={load.retry} />
      ) : !load.data ? (
        <p className="hint">{t("common.loading")}</p>
      ) : !load.data.parts.length ? (
        <Panel>
          <Empty icon="inbox" title={t("listkpi.empty")} text={t("listkpi.emptyHint")} action={open} />
        </Panel>
      ) : (
        <Figures data={load.data} open={open} />
      )}
    </>
  );
}

function Tile({
  label,
  value,
  sub,
  id,
  onClick,
}: {
  label: string;
  value: string;
  sub?: string;
  id: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className="kpi-tile" data-testid={`listkpi-${id}`} onClick={onClick}>
      <span className="kpi-tile-head">
        <span className="kpi-tile-label">{label}</span>
      </span>
      <span className="kpi-tile-value">{value}</span>
      {sub ? <span className="kpi-tile-sub">{sub}</span> : null}
    </button>
  );
}

const groupTable = (key: string, title: string, first: string, groups: readonly ListGroup[]): StatTable => ({
  key,
  title,
  columns: [
    { label: first },
    { label: t("stats.col.parts"), kind: "number" },
    { label: t("stats.col.share"), kind: "percent" },
    { label: t("listkpi.col.cost"), kind: "eur" },
    { label: t("listkpi.col.costShare"), kind: "percent" },
    { label: t("listkpi.col.days"), kind: "days" },
    { label: t("listkpi.col.late", { days: LONG_DELIVERY_DAYS }), kind: "number" },
    { label: t("listkpi.col.stock"), kind: "eur" },
  ],
  rows: groups.map((g) => [
    nameOf(g.name),
    g.parts,
    g.partsShare,
    g.cost,
    g.costShare,
    g.days,
    g.late,
    g.stock,
  ]),
});

const partsTable = (title: string, parts: readonly ListPart[]): StatTable => ({
  key: "list-parts",
  title,
  columns: [
    { label: t("listkpi.col.part") },
    { label: t("check.col.matnr") },
    { label: t("listkpi.col.partNo") },
    { label: t("stats.col.supplier") },
    { label: t("listkpi.col.machine") },
    { label: t("listkpi.col.qty"), kind: "number" },
    { label: t("listkpi.col.moq"), kind: "number" },
    { label: t("listkpi.col.price"), kind: "eur" },
    { label: t("listkpi.field.currency") },
    { label: t("listkpi.col.cost"), kind: "eur" },
    { label: t("listkpi.field.lead_time"), kind: "days" },
    { label: t("listkpi.field.min_stock"), kind: "number" },
    { label: t("listkpi.field.date") },
  ],
  rows: parts.map((p) => [
    p.description || p.partNo || p.matnr,
    p.matnr,
    p.partNo,
    p.supplier,
    p.machine,
    p.quantity,
    p.moq,
    p.price,
    p.currency,
    p.cost,
    p.days,
    p.minStock,
    p.date,
  ]),
  links: parts.map((p) => (p.part_id ? hrefFor("parts", p.part_id) : "")),
});

/** The biggest groups as bars, the others together. */
function GroupBars({
  title,
  groups,
  value,
  format,
  testId,
  onPick,
}: {
  title: string;
  groups: readonly ListGroup[];
  value: (g: ListGroup) => number;
  format?: (v: number) => string;
  testId: string;
  onPick: (g: ListGroup) => void;
}) {
  const rows = [...groups].sort((a, b) => value(b) - value(a)).filter((g) => value(g));
  const rest = rows.slice(TOP);
  return (
    <Panel title={title} icon="chart">
      {rows.length ? (
        <>
          <BarList
            testId={testId}
            label={title}
            wide
            format={format}
            onPick={(key) => onPick(groups.find((g) => g.key === key)!)}
            rows={rows.slice(0, TOP).map((g) => ({ key: g.key, label: nameOf(g.name), value: value(g) }))}
          />
          {rest.length ? (
            <p className="hint">
              {t("listkpi.rest", {
                count: rest.length,
                value: (format ?? String)(rest.reduce((n, g) => n + value(g), 0)),
              })}
            </p>
          ) : null}
        </>
      ) : (
        <Empty icon="inbox" title={t("stats.none")} />
      )}
    </Panel>
  );
}

function Figures({ data, open }: { data: ListParts; open: React.ReactNode }) {
  const { ds } = useApp();
  const toast = useToast();
  const [year, setYear] = useState<number | null>(null);
  const [pick, setPick] = useState<Pick | null>(null);
  const [busy, setBusy] = useState(false);
  const details = useRef<HTMLDivElement>(null);
  const years = useMemo(() => listYears(data.parts), [data]);
  const f = useMemo(() => {
    const parts = year === null ? data.parts : data.parts.filter((p) => p.date.startsWith(`${year}-`));
    return {
      parts,
      suppliers: groupParts(parts, "supplier"),
      machines: groupParts(parts, "machine"),
      types: groupParts(parts, "type"),
      added: newParts(parts, year),
      missing: missingFields(parts),
      late: parts.filter(isLate).length,
      moqAbove: parts.filter(isMoqAbove).length,
      withStock: parts.filter((p) => p.stock !== null).length,
      days: averageDays(parts),
    };
  }, [data, year]);
  const shown = useMemo(
    () => (pick ? f.parts.filter(pick.has) : [...f.parts]).sort((a, b) => pick?.sort?.(a, b) || byCost(a, b)),
    [f, pick],
  );

  const show = (p: Pick | null) => {
    setPick(p);
    // the table is at the end of the page
    details.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  };
  const showGroup = (by: "supplier" | "machine" | "type") => (g: ListGroup) =>
    show({ title: nameOf(g.name), has: (p) => inGroup(p, by, g.key) });

  const suppliers = groupTable(
    "list-suppliers",
    t("listkpi.suppliers"),
    t("stats.col.supplier"),
    f.suppliers,
  );
  const machines = groupTable("list-machines", t("listkpi.machines"), t("listkpi.col.machine"), f.machines);
  const types = groupTable("list-types", t("listkpi.types"), t("stats.col.type"), f.types);
  const added: StatTable = {
    key: "list-added",
    title: t(year === null ? "listkpi.perYear" : "listkpi.perMonth"),
    columns: [{ label: t("dash.period") }, { label: t("stats.col.parts"), kind: "number" }],
    rows: f.added.map((m) => [m.label, m.count]),
  };
  const missing: StatTable = {
    key: "list-missing",
    title: t("listkpi.missing"),
    columns: [{ label: t("listkpi.col.field") }, { label: t("stats.col.parts"), kind: "number" }],
    rows: f.missing.map((m) => [fieldName(m.field), m.count]),
  };
  const parts = partsTable(
    pick ? t("listkpi.partsOf", { name: pick.title, count: shown.length }) : t("listkpi.expensive"),
    shown,
  );

  async function excel() {
    setBusy(true);
    try {
      const all = partsTable(t("listkpi.allParts"), [...f.parts].sort(byCost));
      const tables = [suppliers, machines, types, added, missing, all];
      const out = await exportStats(ds, `all_parts_${year ?? "all"}`, tables);
      downloadBlob(new Blob([out.bytes as BlobPart], { type: XLSX_MIME }), out.fileName);
      toast("success", t("stats.exported", { file: out.fileName }));
    } catch (e) {
      toast("error", errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="audit-filters stats-filters">
        <label>
          <span>{t("listkpi.year")}</span>
          <select
            value={year ?? ""}
            onChange={(e) => {
              setYear(e.target.value ? Number(e.target.value) : null);
              setPick(null);
            }}
          >
            <option value="">{t("stats.allYears")}</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn" disabled={busy} onClick={() => void excel()}>
          <Icon name="download" size={14} />
          {t("stats.excel")}
        </button>
        {open}
      </div>
      <div className="kpi-row" data-testid="listkpi-tiles">
        <Tile
          id="parts"
          label={t("listkpi.tile.parts")}
          value={showCell(f.parts.length)}
          sub={t("listkpi.tile.partsSub", { count: f.suppliers.filter((g) => g.name).length })}
          onClick={() => show(null)}
        />
        <Tile
          id="cost"
          label={t("listkpi.tile.cost")}
          value={euro(costOf(f.parts))}
          sub={t("listkpi.tile.costSub")}
          onClick={() => show({ title: t("listkpi.tile.cost"), has: (p) => p.cost !== null })}
        />
        <Tile
          id="stock"
          label={t("listkpi.tile.stock")}
          value={euro(stockOf(f.parts))}
          sub={t("listkpi.tile.stockSub", { count: f.withStock })}
          onClick={() =>
            show({
              title: t("listkpi.tile.stock"),
              has: (p) => p.stock !== null,
              sort: (a, b) => b.stock! - a.stock!,
            })
          }
        />
        <Tile
          id="days"
          label={t("listkpi.tile.days")}
          value={showCell(f.days, "days")}
          onClick={() => show({ title: t("listkpi.tile.days"), has: (p) => p.days !== null, sort: LONGEST })}
        />
        <Tile
          id="late"
          label={t("listkpi.tile.late", { days: LONG_DELIVERY_DAYS })}
          value={showCell(f.late)}
          sub={t("listkpi.tile.lateSub")}
          onClick={() =>
            show({
              title: t("listkpi.tile.late", { days: LONG_DELIVERY_DAYS }),
              has: isLate,
              sort: LONGEST,
            })
          }
        />
        <Tile
          id="moq"
          label={t("listkpi.tile.moq")}
          value={showCell(f.moqAbove)}
          sub={t("listkpi.tile.moqSub")}
          onClick={() => show({ title: t("listkpi.tile.moq"), has: isMoqAbove })}
        />
      </div>
      <p className="hint">
        {t("listkpi.hint")} {data.deleted ? t("listkpi.deleted", { count: data.deleted }) : null}{" "}
        {data.noRate.length
          ? t("listkpi.noRate", {
              what: data.noRate.map((r) => `${r.currency} (${r.count})`).join(", "),
            })
          : null}
      </p>
      <div className="dash-grid">
        <GroupBars
          testId="listkpi-supplier-cost"
          title={t("listkpi.supplierCost")}
          groups={f.suppliers}
          value={(g) => g.cost}
          format={euro}
          onPick={showGroup("supplier")}
        />
        <GroupBars
          testId="listkpi-supplier-parts"
          title={t("listkpi.supplierParts")}
          groups={f.suppliers}
          value={(g) => g.parts}
          onPick={showGroup("supplier")}
        />
        <StatTableView
          table={suppliers}
          wide
          onPick={(i) => showGroup("supplier")(f.suppliers[i]!)}
          hint={t("listkpi.clickHint")}
        />
        <GroupBars
          testId="listkpi-machine-cost"
          title={t("listkpi.machineCost")}
          groups={f.machines}
          value={(g) => g.cost}
          format={euro}
          onPick={showGroup("machine")}
        />
        <GroupBars
          testId="listkpi-type-cost"
          title={t("listkpi.typeCost")}
          groups={f.types}
          value={(g) => g.cost}
          format={euro}
          onPick={showGroup("type")}
        />
        <Panel title={added.title} icon="activity">
          <ColumnChart
            testId="listkpi-added"
            label={added.title}
            series={[{ key: "count", label: t("stats.col.parts") }]}
            rows={f.added.map((m) => ({ label: m.label, values: { count: m.count } }))}
          />
        </Panel>
        <Panel title={missing.title} icon="edit">
          <p className="hint group-sub">{t("listkpi.missingHint")}</p>
          <BarList
            testId="listkpi-missing"
            label={missing.title}
            wide
            onPick={(key) =>
              show({
                title: t("listkpi.without", { field: fieldName(key) }),
                has: (p) => (p.missing as string[]).includes(key),
              })
            }
            rows={f.missing.map((m) => ({ key: m.field, label: fieldName(m.field), value: m.count }))}
          />
        </Panel>
      </div>
      <div ref={details} className="list-parts" data-testid="listkpi-details">
        <StatTableView table={parts} limit={PARTS_SHOWN} />
      </div>
    </>
  );
}
