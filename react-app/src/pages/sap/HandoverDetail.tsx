/**
 * One hand-over batch: what was exported, the file and a preview of its Parts rows (M5.2); the parts with their
 * SAP result, import of the filled file and the SAP number by hand (M5.3).
 */
import { useEffect, useRef, useState } from "react";
import { useApp } from "../../app/AppContext";
import type { Cell } from "../../domain/reference-parsers";
import { t } from "../../i18n/t";
import { readWorkbook } from "../../services/excel-read";
import { handoverFile, type Handover } from "../../services/sap-export-service";
import { previewResults, type ResultPreview } from "../../services/sap-results-service";
import type { RecordOf } from "../../domain/types";
import { STATUS_CHIP, statusLabel } from "../parts/part-format";
import { useToast } from "../../ui/Toasts";
import { EnterNumberDialog, ImportResultsDialog, NotCreatedDialog } from "./ResultDialogs";
import { hrefFor } from "../../shell/routes";
import { downloadBlob } from "../../ui/download";
import { Icon } from "../../ui/Icon";
import { Empty, PageHead, Panel } from "../../ui/kit";
import { LoadFailed, errorText } from "../../ui/useLoad";

/** Columns of the Parts sheet shown in the preview (the file has all of them). */
const PREVIEW = [
  "Create (Y/N)",
  "Description EN (max 40)",
  "Description DE (max 40)",
  "Base UoM",
  "Material group (36..)",
  "Class (ECL_B_..)",
  "Mfr Part Number",
  "Manufact. / supplier no. (SAP)",
  "Country of origin",
  "Moving price",
  "Use for (lines), e.g. DSM; ECP; FET or HIRATA MAG or N/A",
];

interface Preview {
  header: string[];
  rows: { row: number; cells: Cell[] }[];
  defaults: number;
  sheets: string[];
}

export function HandoverDetail({ id }: { id: string }) {
  const { ds, can } = useApp();
  const toast = useToast();
  const [h, setH] = useState<Handover | null | undefined>(undefined);
  const [parts, setParts] = useState<RecordOf<"parts">[]>([]);
  const [reload, setReload] = useState(0);
  const [entering, setEntering] = useState<RecordOf<"parts"> | null>(null);
  const [failing, setFailing] = useState<RecordOf<"parts"> | null>(null);
  const [importing, setImporting] = useState<{
    name: string;
    bytes: Uint8Array;
    preview: ResultPreview;
  } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; mime: string; bytes: Uint8Array } | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    ds.repo("handovers")
      .get(id)
      .then(async (rec) => {
        if (!live) return;
        setH(rec ?? null);
        const ps = await Promise.all(((rec?.part_ids ?? []) as string[]).map((p) => ds.repo("parts").get(p)));
        if (!live) return;
        setParts(ps.filter((p): p is RecordOf<"parts"> => !!p));
        if (!rec?.content) return;
        const f = await handoverFile(ds, id);
        const wb = await readWorkbook(f.bytes);
        const [head = [], ...rows] = wb.Parts ?? [];
        const header = head.map((c) => String(c ?? ""));
        const idx = PREVIEW.map((p) => header.indexOf(p));
        if (!live) return;
        setFile(f);
        setPreview({
          header: PREVIEW,
          rows: rows
            .map((r, i) => ({ row: i + 2, cells: idx.map((j) => (j >= 0 ? (r[j] ?? null) : null)) }))
            .filter((r) => r.cells.some((c) => c !== null && c !== "")),
          defaults: Math.max(0, (wb.Defaults?.length ?? 1) - 1),
          sheets: Object.keys(wb),
        });
      })
      .catch((e: unknown) => live && setError(errorText(e)));
    return () => {
      live = false;
    };
  }, [ds, id, reload]);

  async function chooseFile(f: File | undefined) {
    if (!f) return;
    const bytes = new Uint8Array(await f.arrayBuffer());
    setImporting({ name: f.name, bytes, preview: await previewResults(ds, id, bytes) });
    if (fileInput.current) fileInput.current.value = "";
  }
  const done = (msg: string) => {
    toast("success", msg);
    setReload((n) => n + 1);
  };

  if (error)
    return (
      <LoadFailed
        error={error}
        retry={() => {
          setError(null);
          setReload((n) => n + 1);
        }}
      />
    );
  if (h === undefined) return <p className="hint">{t("common.loading")}</p>;
  if (h === null)
    return (
      <Empty
        icon="search"
        title={t("sap.handoverMissing", { id })}
        action={<a href={hrefFor("sap")}>{t("sap.back")}</a>}
      />
    );
  const partIds = (h.part_ids ?? []) as string[];
  return (
    <>
      <PageHead
        title={h.id}
        sub={t("sap.handoverSub", { system: h.sap_system, count: partIds.length, file: h.file_name })}
      >
        <a className="btn" href={hrefFor("sap")}>
          <Icon name="chevron_left" size={14} />
          {t("sap.back")}
        </a>
        {can("sap.import_results") ? (
          <>
            <input
              ref={fileInput}
              id="result-file"
              type="file"
              accept=".xlsx"
              hidden
              onChange={(e) => void chooseFile(e.target.files?.[0])}
            />
            <button type="button" className="btn" onClick={() => fileInput.current?.click()}>
              <Icon name="refresh" size={14} />
              {t("sap.importResults")}
            </button>
          </>
        ) : null}
        {file ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => downloadBlob(new Blob([file.bytes as BlobPart], { type: file.mime }), file.name)}
          >
            <Icon name="download" size={14} />
            {t("sap.download")}
          </button>
        ) : null}
      </PageHead>
      <Panel title={t("sap.handoverFacts")} icon="info">
        <dl className="quote-fields" data-testid="handover-fields">
          <dt>{t("sap.col.system")}</dt>
          <dd>{h.sap_system}</dd>
          <dt>{t("sap.exportedBy")}</dt>
          <dd>
            {h.exported_by}
            <span className="hint supplier-no">
              {String(h.exported_at ?? "")
                .slice(0, 16)
                .replace("T", " ")}
            </span>
          </dd>
          <dt>{t("sap.fileName")}</dt>
          <dd>{h.file_name}</dd>
          <dt>{t("sap.col.result")}</dt>
          <dd>{h.result_summary || t("sap.waitingResults")}</dd>
        </dl>
      </Panel>
      {entering ? (
        <EnterNumberDialog
          part={entering}
          onClose={() => setEntering(null)}
          onDone={(p) => done(t("sap.enteredToast", { id: p.id, matnr: p.sap_matnr ?? "" }))}
        />
      ) : null}
      {failing ? (
        <NotCreatedDialog
          part={failing}
          onClose={() => setFailing(null)}
          onDone={(p) => done(t("sap.notCreatedToast", { id: p.id }))}
        />
      ) : null}
      {importing ? (
        <ImportResultsDialog
          handoverId={id}
          fileName={importing.name}
          bytes={importing.bytes}
          preview={importing.preview}
          onClose={() => setImporting(null)}
          onDone={(r) => done(t("sap.importedToast", { created: r.created.length, failed: r.failed.length }))}
        />
      ) : null}
      <Panel title={t("sap.handoverPartsTitle", { count: partIds.length })} icon="grid">
        <div className="table-wrap">
          <table className="grid ref-grid" data-testid="handover-parts">
            <thead>
              <tr>
                <th scope="col">{t("sap.col.row")}</th>
                <th scope="col">{t("sap.col.id")}</th>
                <th scope="col">{t("sap.col.desc")}</th>
                <th scope="col">{t("sap.col.status")}</th>
                <th scope="col">{t("sap.matnr")}</th>
                <th scope="col">{t("sap.col.message")}</th>
                <th scope="col">{t("sap.col.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {partIds.map((pid, i) => {
                const p = parts.find((x) => x.id === pid);
                const open = p?.status === "in_handover" && p.handover_batch_id === id;
                return (
                  <tr key={pid} data-part={pid}>
                    <td className="num">{i + 2}</td>
                    <td className="nowrap">
                      <a href={hrefFor("parts", pid)}>{pid}</a>
                    </td>
                    <td>
                      <div>{p?.desc_en}</div>
                      <div className="hint">{p?.mfr_part_no}</div>
                    </td>
                    <td>
                      {p ? (
                        <span className={`chip ${STATUS_CHIP[p.status as keyof typeof STATUS_CHIP]}`}>
                          {statusLabel(p.status)}
                        </span>
                      ) : null}
                    </td>
                    <td className="nowrap">{p?.sap_matnr}</td>
                    <td>{p?.sap_message}</td>
                    <td className="nowrap">
                      {open && p && can("sap.enter_number") ? (
                        <>
                          <button type="button" className="btn btn-sm" onClick={() => setEntering(p)}>
                            <Icon name="edit" size={14} />
                            {t("sap.enterNumber")}
                          </button>
                          <button type="button" className="btn btn-sm" onClick={() => setFailing(p)}>
                            <Icon name="close" size={14} />
                            {t("sap.notCreated")}
                          </button>
                        </>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel title={t("sap.previewTitle")} icon="archive">
        {!preview ? (
          <p className="hint">{h.content ? t("common.loading") : t("sap.fileNotKept")}</p>
        ) : (
          <>
            <p className="hint">
              {t("sap.previewHint", { sheets: preview.sheets.join(", "), defaults: preview.defaults })}
            </p>
            <div className="table-wrap">
              <table className="grid ref-grid" data-testid="handover-preview">
                <thead>
                  <tr>
                    <th scope="col">{t("sap.col.row")}</th>
                    {preview.header.map((c) => (
                      <th key={c} scope="col">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((r) => (
                    <tr key={r.row}>
                      <td className="num">{r.row}</td>
                      {r.cells.map((c, i) => (
                        <td key={i} className={typeof c === "number" ? "num" : undefined}>
                          {c === null ? "" : String(c)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Panel>
    </>
  );
}
