/**
 * Excel workflow on the Parts page (M9.3, decision 86; look M9.5): one panel with four equal steps above the list.
 *  1. drop the supplier PDF (or spare part list) - pick the lines, their To-fill Excel downloads at once;
 *  2. download the To-fill Excel again (all To fill parts that match the search);
 *  3. drop the filled Excel - preview, then save / submit;
 *  4. Create in SAP (request file for the SAP script), the script, and the results file.
 * Only Create in SAP is a filled button; a step without the right says so instead of staying empty.
 */
import type { ReactNode } from "react";
import { useApp } from "../../app/AppContext";
import { permissionLabel } from "../../domain/access-rules";
import type { Permission } from "../../domain/permissions";
import { t } from "../../i18n/t";
import { DropZone } from "../../ui/DropZone";
import { Icon } from "../../ui/Icon";
import { PartsSapBar } from "./PartsSapBar";

const PDF_OR_LIST =
  ".pdf,.xlsx,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const XLSX = ".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function Step({
  n,
  title,
  hint,
  needs,
  children,
}: {
  n: number;
  title: string;
  hint: string;
  /** the rights of this step */
  needs: Permission[];
  children: ReactNode;
}) {
  const { can } = useApp();
  const missing = needs.find((p) => !can(p));
  return (
    <div className="excel-step">
      <h2 className="excel-step-title">
        <span className="excel-step-no">{n}</span>
        {title}
      </h2>
      <p className="excel-step-hint">{hint}</p>
      <div className="excel-step-act">
        {missing ? (
          <p className="step-box no-right">{t("excel.noRight", { right: permissionLabel(missing) })}</p>
        ) : (
          children
        )}
      </div>
    </div>
  );
}

export function ExcelSteps({
  toFillCount,
  reading,
  busy,
  onFiles,
  onDownload,
  onChanged,
}: {
  toFillCount: number;
  reading: boolean;
  busy: boolean;
  /** both drop boxes: a To-fill Excel goes to its preview, a PDF or spare part list to the line picking */
  onFiles: (files: File[]) => void | Promise<void>;
  onDownload: () => void;
  onChanged: () => void;
}) {
  return (
    <section className="panel excel-steps" data-testid="excel-steps" aria-label={t("excel.stepsTitle")}>
      <div className="excel-steps-grid">
        <Step
          n={1}
          title={t("excel.step1")}
          hint={t("excel.step1Hint")}
          needs={["quotes.upload", "parts.create"]}
        >
          <DropZone
            id="parts-pdf-file"
            testId="parts-pdf-drop"
            variant="tile"
            title={reading ? t("common.loading") : t("excel.dropPdf")}
            chooseLabel={t("excel.choose")}
            accept={PDF_OR_LIST}
            multiple
            busy={reading}
            onFiles={onFiles}
          />
        </Step>
        <Step n={2} title={t("excel.step2")} hint={t("excel.step2Hint")} needs={["parts.edit"]}>
          <button
            type="button"
            className="step-box tile"
            disabled={busy || !toFillCount}
            data-testid="to-fill-download"
            onClick={onDownload}
          >
            <Icon name="download" size={20} />
            <strong>{t("excel.toFillCount", { count: toFillCount })}</strong>{" "}
            <span className="step-box-go">{t("excel.step2Button")}</span>
          </button>
        </Step>
        <Step n={3} title={t("excel.step3")} hint={t("excel.step3Hint")} needs={["parts.edit"]}>
          <DropZone
            id="to-fill-file"
            testId="to-fill-drop"
            variant="tile"
            title={reading ? t("common.loading") : t("excel.dropFilled")}
            chooseLabel={t("excel.choose")}
            accept={XLSX}
            multiple
            busy={reading}
            onFiles={onFiles}
          />
        </Step>
        <Step n={4} title={t("excel.step4")} hint={t("excel.step4Hint")} needs={["sap.create"]}>
          <PartsSapBar onChanged={onChanged} />
        </Step>
      </div>
    </section>
  );
}
