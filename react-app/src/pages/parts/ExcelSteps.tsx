/**
 * Excel workflow on the Parts page (M9.3, decision 86): the four steps in one row of cards, above the list.
 *  1. drop the supplier PDF (or spare part list) - pick the lines, their To-fill Excel downloads at once;
 *  2. download the To-fill Excel again (all To fill parts that match the search);
 *  3. drop the filled Excel - preview, then save / submit;
 *  4. Create in SAP (request file for the SAP script), the script, and the results file.
 */
import { t } from "../../i18n/t";
import { DropZone } from "../../ui/DropZone";
import { Icon } from "../../ui/Icon";
import { PartsSapBar } from "./PartsSapBar";

const PDF_OR_LIST =
  ".pdf,.xlsx,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const XLSX = ".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function ExcelSteps({
  canRead,
  canFill,
  toFillCount,
  reading,
  busy,
  onFiles,
  onDownload,
  onChanged,
}: {
  /** may drop a PDF (quotes.upload + parts.create) */
  canRead: boolean;
  /** may download / drop the To-fill Excel (parts.edit) */
  canFill: boolean;
  toFillCount: number;
  reading: boolean;
  busy: boolean;
  /** both drop boxes: a To-fill Excel goes to its preview, a PDF or spare part list to the line picking */
  onFiles: (files: File[]) => void | Promise<void>;
  onDownload: () => void;
  onChanged: () => void;
}) {
  return (
    <section className="excel-steps" data-testid="excel-steps" aria-label={t("excel.stepsTitle")}>
      <div className="excel-step">
        <h3>{t("excel.step1")}</h3>
        <p className="hint">{t("excel.step1Hint")}</p>
        {canRead ? (
          <DropZone
            id="parts-pdf-file"
            testId="parts-pdf-drop"
            title={reading ? t("common.loading") : t("excel.dropPdf")}
            chooseLabel={t("toFill.choose")}
            accept={PDF_OR_LIST}
            multiple
            busy={reading}
            onFiles={onFiles}
          />
        ) : null}
      </div>
      <div className="excel-step">
        <h3>{t("excel.step2")}</h3>
        <p className="hint">{t("excel.step2Hint")}</p>
        {canFill ? (
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy || !toFillCount}
            data-testid="to-fill-download"
            onClick={onDownload}
          >
            <Icon name="download" size={14} />
            {t("excel.step2Button", { count: toFillCount })}
          </button>
        ) : null}
      </div>
      <div className="excel-step">
        <h3>{t("excel.step3")}</h3>
        <p className="hint">{t("excel.step3Hint")}</p>
        {canFill ? (
          <DropZone
            id="to-fill-file"
            testId="to-fill-drop"
            title={reading ? t("common.loading") : t("excel.dropFilled")}
            chooseLabel={t("toFill.choose")}
            accept={XLSX}
            multiple
            busy={reading}
            onFiles={onFiles}
          />
        ) : null}
      </div>
      <div className="excel-step">
        <h3>{t("excel.step4")}</h3>
        <p className="hint">{t("excel.step4Hint")}</p>
        <PartsSapBar onChanged={onChanged} compact />
      </div>
    </section>
  );
}
