/**
 * Excel workflow on the Parts page (M9.7, decision 90; look M9.5): one panel with three equal steps above the list.
 *  1. add the supplier quote (PDF or spare part list) - pick the lines, the Excel to fill is saved at once;
 *  2. return the filled Excel - preview, then the parts are saved and the SAP file is saved at once;
 *  3. run the SAP script with that file; the results are on SAP Monitor.
 * A step without the right says so instead of staying empty.
 */
import type { ReactNode } from "react";
import { useApp } from "../../app/AppContext";
import { permissionLabel } from "../../domain/access-rules";
import type { Permission } from "../../domain/permissions";
import { t } from "../../i18n/t";
import { DropZone } from "../../ui/DropZone";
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
  ready,
  waiting,
  reading,
  onFiles,
  onChanged,
}: {
  /** the SAP systems of the parts that are Ready for SAP (one entry per part) */
  ready: string[];
  waiting: number;
  reading: boolean;
  /** both drop boxes: a filled Excel goes to its preview, a PDF or spare part list to the line picking */
  onFiles: (files: File[]) => void | Promise<void>;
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
        <Step n={3} title={t("excel.step3")} hint={t("excel.step3Hint")} needs={[]}>
          <PartsSapBar ready={ready} waiting={waiting} onChanged={onChanged} />
        </Step>
      </div>
    </section>
  );
}
