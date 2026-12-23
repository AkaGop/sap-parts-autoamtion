/**
 * Check against SAP (M15.1), #/sap-monitor/check: drop the MB52 list, see what does not fit, take it along as Excel.
 * Nothing is changed here. Rules: domain/sap-check.ts, reading and keeping: services/sap-check-service.ts.
 */
import { useState } from "react";
import { useApp } from "../../app/AppContext";
import { permissionLabel } from "../../domain/access-rules";
import type { CheckField, CheckPart, SapMaterial } from "../../domain/sap-check";
import { t, type TextKey } from "../../i18n/t";
import {
  openSapList,
  runSapCheck,
  sapChecks,
  type CheckReport,
  type OpenedList,
} from "../../services/sap-check-service";
import { XLSX_MIME } from "../../services/sap-export-service";
import { exportTables, type StatTable } from "../../services/stats-service";
import { hrefFor } from "../../shell/routes";
import { downloadBlob } from "../../ui/download";
import { DropZone } from "../../ui/DropZone";
import { Icon } from "../../ui/Icon";
import { PageHead, Panel } from "../../ui/kit";
import { useToast } from "../../ui/Toasts";
import { errorText, LoadFailed, useLoad } from "../../ui/useLoad";
import { StatTableView } from "../dashboard/StatTableView";
import { partLabel, statusLabel } from "../parts/part-format";

const LISTS = ["missing", "waiting", "different", "unknown"] as const;
type List = (typeof LISTS)[number];
const NEEDED: CheckField[] = ["matnr", "description"];

const name = (p: CheckPart) => partLabel(p as unknown as Parameters<typeof partLabel>[0]);
const col = (key: string, kind?: "number" | "eur") => ({ label: t(`check.col.${key}` as TextKey), kind });
const sapCols = [
  col("matnr"),
  col("sapText"),
  col("group"),
  col("stock", "number"),
  col("value", "eur"),
  col("currency"),
];
const sapCells = (m: SapMaterial) => [m.matnr, m.description, m.group, m.stock, m.value, m.currency];

function tablesOf(r: CheckReport): Record<List | "stock", StatTable> {
  const table = (
    key: List | "stock",
    rest: Pick<StatTable, "columns" | "rows">,
    parts?: CheckPart[],
  ): StatTable => ({
    key: `check-${key}`,
    title: t(`check.list.${key}`),
    ...rest,
    links: parts?.map((p) => hrefFor("parts", p.id)),
  });
  return {
    missing: table(
      "missing",
      {
        columns: [col("part"), col("matnr"), col("why")],
        rows: r.missing.map((x) => [
          name(x.part),
          x.part.sap_matnr ?? "",
          t(x.deleted ? "check.why.deleted" : "check.why.missing"),
        ]),
      },
      r.missing.map((x) => x.part),
    ),
    waiting: table(
      "waiting",
      {
        columns: [col("part"), col("status"), col("matnr"), col("sapText")],
        rows: r.waiting.map((x) => [
          name(x.part),
          statusLabel(x.part.status),
          x.material.matnr,
          x.material.description,
        ]),
      },
      r.waiting.map((x) => x.part),
    ),
    different: table(
      "different",
      {
        columns: [col("part"), col("matnr"), col("field"), col("inApp"), col("inSap")],
        rows: r.different.map((x) => [
          name(x.part),
          x.material.matnr,
          t(`check.field.${x.field}`),
          x.app,
          x.sap,
        ]),
      },
      r.different.map((x) => x.part),
    ),
    unknown: table("unknown", { columns: sapCols, rows: r.unknown.map(sapCells) }),
    stock: table("stock", {
      columns: [col("part"), ...sapCols, col("price", "eur")],
      rows: r.stock.map((x) => [name(x.part), ...sapCells(x.material), x.material.price]),
    }),
  };
}

export function SapCheckPage() {
  const { ds, can, access } = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /** a file whose columns were not recognised */
  const [list, setList] = useState<OpenedList | null>(null);
  const [chosen, setChosen] = useState<Partial<Record<CheckField, number>>>({});
  const [report, setReport] = useState<CheckReport | null>(null);
  const load = useLoad(() => sapChecks(ds), [ds, report]);
  const allowed = can("sap.check");

  const work = async (step: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await step();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const check = async (l: OpenedList, columns: typeof chosen) => {
    setReport(await runSapCheck(ds, l, columns, { user: access.email || "local", now: new Date() }));
    setList(null);
  };
  const take = (file: File | undefined) =>
    work(async () => {
      if (!file) return;
      setReport(null);
      setList(null);
      setChosen({});
      const opened = await openSapList(ds, file.name, new Uint8Array(await file.arrayBuffer()));
      if (opened.open.length) setList(opened);
      else await check(opened, {});
    });
  const tables = report ? tablesOf(report) : null;
  const save = () =>
    work(async () => {
      if (!report || !tables) return;
      const file = `SAP_check_${report.run.at.slice(0, 10)}.xlsx`;
      const out = await exportTables(ds, file, Object.values(tables));
      downloadBlob(new Blob([out.bytes as BlobPart], { type: XLSX_MIME }), out.fileName);
      toast("success", t("check.saved", { file: out.fileName }));
    });
  const ready = !!list && list.open.every((f) => chosen[f] !== undefined);
  const runs = load.data ?? [];

  return (
    <>
      <PageHead title={t("check.title")} sub={t("check.sub")}>
        <a className="btn btn-sm" href={hrefFor("sap-monitor")}>
          {t("check.back")}
        </a>
      </PageHead>
      <div className="sap-check">
        {allowed ? (
          <DropZone
            id="sap-check-file"
            testId="sap-check-drop"
            variant="tile"
            title={busy ? t("check.reading") : t("check.drop")}
            hint={t("check.dropHint")}
            chooseLabel={t("excel.choose")}
            accept=".xlsx,.txt,.xls"
            busy={busy}
            onFiles={(files) => take(files[0])}
          />
        ) : (
          <p className="step-box no-right">{t("excel.noRight", { right: permissionLabel("sap.check") })}</p>
        )}
        {error ? (
          <p className="form-error" role="alert" data-testid="sap-check-error">
            {error}
          </p>
        ) : null}

        {list ? (
          <Panel title={t("check.columns")} icon="grid">
            <p className="hint">{t("check.columnsHint")}</p>
            <div className="sap-check-columns">
              {NEEDED.filter((f) => list.open.includes(f)).map((f) => (
                <div key={f} className="field">
                  <label htmlFor={`check-column-${f}`}>{t(`check.column.${f}` as TextKey)}</label>
                  <select
                    id={`check-column-${f}`}
                    className="input"
                    value={chosen[f] ?? ""}
                    onChange={(e) =>
                      setChosen({
                        ...chosen,
                        [f]: e.target.value === "" ? undefined : Number(e.target.value),
                      })
                    }
                  >
                    <option value="">{t("check.choose")}</option>
                    {list.table.headers.map((h, i) =>
                      h ? (
                        <option key={i} value={i}>
                          {h}
                        </option>
                      ) : null,
                    )}
                  </select>
                </div>
              ))}
              <button
                type="button"
                className="btn btn-primary"
                disabled={!ready || busy}
                onClick={() => void work(() => check(list, chosen))}
              >
                {t("check.go")}
              </button>
            </div>
          </Panel>
        ) : null}

        {report && tables ? (
          <div className="sap-check" data-testid="sap-check-result">
            {report.run.incomplete ? (
              <p className="notice" role="alert">
                {t("check.incomplete")}
              </p>
            ) : null}
            <div className="kpi-row">
              {LISTS.map((k) => (
                <div key={k} className="kpi-tile" data-testid={`check-n-${k}`}>
                  <span className="kpi-tile-head">
                    <span className="kpi-tile-label">{t(`check.list.${k}`)}</span>
                  </span>
                  <span className="kpi-tile-value">{report.run[k]}</span>
                </div>
              ))}
            </div>
            <p>
              {t("check.read", { count: report.run.materials })}{" "}
              {report.otherPlants ? t("check.otherPlants", { count: report.otherPlants }) : null}{" "}
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void save()}>
                <Icon name="download" size={14} />
                {t("check.excel")}
              </button>
            </p>
            {LISTS.map((k) =>
              tables[k].rows.length ? (
                <StatTableView key={k} table={tables[k]} hint={t(`check.hint.${k}`)} />
              ) : null,
            )}
          </div>
        ) : null}

        {load.error ? <LoadFailed error={load.error} retry={load.retry} /> : null}
        {runs.length ? (
          <StatTableView
            table={{
              key: "check-runs",
              title: t("check.runs"),
              columns: [
                col("date"),
                col("file"),
                col("materials", "number"),
                ...LISTS.map((k) => col(k, "number")),
              ],
              rows: runs.map((r) => [
                new Date(r.at).toLocaleString("en-GB"),
                r.file,
                r.materials,
                ...LISTS.map((k) => r[k]),
              ]),
            }}
          />
        ) : null}
      </div>
    </>
  );
}
