/**
 * All tabs of the dashboard but Today (M15.2, decisions 128 to 130): they count the same parts with the same filter. This is the
 * frame: loading, filter, Excel, and the parts behind a figure; what each tab shows is in views.tsx.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../../app/AppContext";
import { partsFor, quoteDay, yearsOf } from "../../domain/dash-figures";
import { byCost } from "../../domain/list-stats";
import { managementKpis } from "../../domain/management";
import { t } from "../../i18n/t";
import { keepKpis, monthBefore } from "../../services/kpi-history-service";
import { XLSX_MIME } from "../../services/sap-export-service";
import { exportStats, loadStatData, type StatData } from "../../services/stats-service";
import { downloadBlob } from "../../ui/download";
import { Icon } from "../../ui/Icon";
import { Empty, Panel } from "../../ui/kit";
import { useToast } from "../../ui/Toasts";
import { errorText, LoadFailed, useLoad } from "../../ui/useLoad";
import { ListLoad } from "../masterlist/ListLoad";
import { partsTable, type Pick } from "./figure-kit";
import { StatTableView } from "./StatTableView";
import type { StatTab } from "./view-types";
import { VIEWS } from "./views";

/** parts shown behind a figure; the Excel has all of them */
const PARTS_SHOWN = 100;

export function StatsTab({ tab }: { tab: StatTab }) {
  const { ds, can } = useApp();
  const load = useLoad<StatData>(() => loadStatData(ds), [ds]);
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
      ) : !load.data.list.parts.length && !load.data.quotes.length ? (
        <Panel>
          <Empty icon="inbox" title={t("listkpi.empty")} text={t("listkpi.emptyHint")} action={open} />
        </Panel>
      ) : (
        <Figures tab={tab} data={load.data} open={open} reload={load.retry} />
      )}
    </>
  );
}

function Figures({
  tab,
  data,
  open,
  reload,
}: {
  tab: StatTab;
  data: StatData;
  open: React.ReactNode;
  reload: () => void;
}) {
  const { ds } = useApp();
  const toast = useToast();
  const today = useMemo(() => new Date(), []);
  const [year, setYear] = useState<number | null>(null);
  // in training everything is a test
  const [tests, setTests] = useState(ds.training);
  const [picked, setPicked] = useState<{ tab: StatTab; pick: Pick } | null>(null);
  const [busy, setBusy] = useState(false);
  const details = useRef<HTMLDivElement>(null);
  const { list } = data;
  const years = useMemo(
    () =>
      yearsOf([
        ...list.parts.map((p) => p.date),
        ...data.quotes.map(quoteDay),
        ...data.missing.map((m) => m.day),
      ]),
    [data, list],
  );
  const f = useMemo(() => ({ year, tests }), [year, tests]);
  const parts = useMemo(() => partsFor(list.parts, f), [list, f]);
  const day = today.toISOString().slice(0, 10);
  const { longDays } = list;
  // last month was kept without a filter: only then it says something
  const before = useMemo(
    () => (year === null && tests === ds.training ? monthBefore(data.history, day, longDays) : null),
    [data, year, tests, ds, day, longDays],
  );
  useEffect(() => {
    const all = partsFor(list.parts, { year: null, tests: ds.training });
    // not worth a message: the next one who looks tries again
    if (all.length) keepKpis(ds, { day, longDays, values: managementKpis(all) }).catch(() => {});
  }, [ds, list, day, longDays]);
  const view = useMemo(
    () => VIEWS[tab]({ data, parts, f, today, before, reload, show: (pick) => setPicked({ tab, pick }) }),
    [tab, data, parts, f, today, before, reload],
  );
  // what was clicked belongs to its tab
  const clicked = picked?.tab === tab ? picked.pick : null;
  const pick = clicked ?? view.first;
  const shown = useMemo(
    () => (pick ? parts.filter(pick.has).sort((a, b) => pick.sort?.(a, b) || byCost(a, b)) : []),
    [parts, pick],
  );
  useEffect(() => {
    // the table is at the end of the page
    if (picked) details.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }, [picked]);

  const testParts = list.parts.filter((p) => p.test).length;
  const filter = (change: () => void) => {
    change();
    setPicked(null);
  };

  async function excel() {
    setBusy(true);
    try {
      const all = partsTable(t("listkpi.allParts"), [...parts].sort(byCost));
      const out = await exportStats(ds, `${tab}_${year ?? "all"}`, [...view.tables, all]);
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
      <div className="audit-filters stats-filters" data-testid="stats-filters">
        <label>
          <span>{t("stats.year")}</span>
          <select
            value={year ?? ""}
            onChange={(e) => filter(() => setYear(e.target.value ? Number(e.target.value) : null))}
          >
            <option value="">{t("stats.allYears")}</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>{t("stats.which")}</span>
          <select
            value={tests ? "tests" : "real"}
            onChange={(e) => filter(() => setTests(e.target.value === "tests"))}
          >
            <option value="real">{t("stats.real")}</option>
            <option value="tests">{t("stats.withTests")}</option>
          </select>
        </label>
        <button type="button" className="btn" disabled={busy} onClick={() => void excel()}>
          <Icon name="download" size={14} />
          {t("stats.excel")}
        </button>
        {open}
      </div>
      <p className="hint stats-notes" data-testid="stats-notes">
        {t("listkpi.hint")} {list.deleted ? t("listkpi.deleted", { count: list.deleted }) : null}{" "}
        {testParts && !tests ? t("stats.testsLeftOut", { count: testParts }) : null}{" "}
        {list.noRate.length
          ? t("listkpi.noRate", {
              what: list.noRate.map((r) => `${r.currency} (${r.count})`).join(", "),
            })
          : null}
      </p>
      <h2 className="dash-question">{t(`stats.question.${tab}`)}</h2>
      {view.body}
      {pick ? (
        <div ref={details} className="list-parts" data-testid="stats-details">
          <StatTableView
            table={partsTable(
              clicked ? t("listkpi.partsOf", { name: clicked.title, count: shown.length }) : pick.title,
              shown,
              pick.more,
            )}
            limit={PARTS_SHOWN}
          />
        </div>
      ) : null}
    </>
  );
}
