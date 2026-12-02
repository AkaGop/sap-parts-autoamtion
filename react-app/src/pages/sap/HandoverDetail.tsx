/** One hand-over batch (M5.2): what was exported, the file to download and a preview of its Parts rows. */
import { useEffect, useState } from "react";
import { useApp } from "../../app/AppContext";
import type { Cell } from "../../domain/reference-parsers";
import { t } from "../../i18n/t";
import { readWorkbook } from "../../services/excel-read";
import { handoverFile, type Handover } from "../../services/sap-export-service";
import { hrefFor } from "../../shell/routes";
import { downloadBlob } from "../../ui/download";
import { Icon } from "../../ui/Icon";
import { Empty, PageHead, Panel } from "../../ui/kit";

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
  const { ds } = useApp();
  const [h, setH] = useState<Handover | null | undefined>(undefined);
  const [file, setFile] = useState<{ name: string; mime: string; bytes: Uint8Array } | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  useEffect(() => {
    let live = true;
    void ds
      .repo("handovers")
      .get(id)
      .then(async (rec) => {
        if (!live) return;
        setH(rec ?? null);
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
      });
    return () => {
      live = false;
    };
  }, [ds, id]);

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
          <dt>{t("sap.handoverParts")}</dt>
          <dd>
            {partIds.map((p, i) => (
              <span key={p}>
                {i ? ", " : null}
                <a href={hrefFor("parts", p)}>{p}</a>
              </span>
            ))}
          </dd>
        </dl>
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
