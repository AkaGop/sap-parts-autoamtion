/**
 * The three steps at the top of Parts (M9.7, decisions 90 and 92):
 *  1. add the supplier quote (PDF or spare part list) - pick the lines, the Excel to fill is saved at once;
 *  2. return the filled Excel - preview, then the parts are saved and the text file for SAP is saved at once.
 *     With the setting "Fill in the app" (decision 102) steps 1 and 2 are the fill table below instead;
 *  3. run the SAP script with that file; the results and the script are on SAP Monitor.
 * A step without the right says so instead of staying empty.
 */
import type { ReactNode } from "react";
import { useApp } from "../../app/AppContext";
import { permissionLabel } from "../../domain/access-rules";
import type { Permission } from "../../domain/permissions";
import { t } from "../../i18n/t";
import { DropZone } from "../../ui/DropZone";
import { hrefFor } from "../../shell/routes";
import { Icon } from "../../ui/Icon";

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
  inApp,
  toFill,
  waiting,
  reading,
  onFiles,
}: {
  /** setting "After the PDF": fill in the app instead of an Excel */
  inApp: boolean;
  /** parts that still have something to fill */
  toFill: number;
  /** parts in a text file whose result is not back yet */
  waiting: number;
  reading: boolean;
  /** both drop boxes: a filled Excel goes to its preview, a PDF or spare part list to the line picking */
  onFiles: (files: File[]) => void | Promise<void>;
}) {
  return (
    <section className="panel excel-steps" data-testid="excel-steps" aria-label={t("excel.stepsTitle")}>
      <div className="excel-steps-grid">
        <Step
          n={1}
          title={t("excel.step1")}
          hint={t(inApp ? "excel.step1HintApp" : "excel.step1Hint")}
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
        {inApp ? (
          <Step n={2} title={t("excel.step2App")} hint={t("excel.step2HintApp")} needs={["parts.edit"]}>
            <div className="step-box" data-testid="fill-step">
              <Icon name="grid" size={20} />
              <strong>{toFill ? t("excel.toFill", { count: toFill }) : t("excel.noneToFill")}</strong>
              {toFill ? <span className="hint">{t("excel.toFillGo")}</span> : null}
            </div>
          </Step>
        ) : (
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
        )}
        <Step n={3} title={t("excel.step3")} hint={t("excel.step3Hint")} needs={[]}>
          <a className="step-box tile" href={hrefFor("sap-monitor")} data-testid="open-monitor">
            <Icon name="activity" size={20} />
            <strong>{waiting ? t("excel.waiting", { count: waiting }) : t("excel.noneWaiting")}</strong>
            <span className="step-box-go">{t("excel.openMonitor")}</span>
          </a>
        </Step>
      </div>
    </section>
  );
}
