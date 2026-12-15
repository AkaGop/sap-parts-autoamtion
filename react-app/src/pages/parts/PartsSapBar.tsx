/**
 * Step 3 of the Excel steps (M9.7, decision 90): run the SAP script with the SAP file. The results and the script
 * itself are on SAP Monitor. Parts that are Ready for SAP without a file (filled in the form, or not created last
 * time) get theirs here with Create in SAP (M8.2).
 */
import { useState } from "react";
import { useApp } from "../../app/AppContext";
import { permissionLabel } from "../../domain/access-rules";
import { t } from "../../i18n/t";
import { REQUEST_MIME, type ExportResult } from "../../services/sap-export-service";
import { hrefFor } from "../../shell/routes";
import { downloadBlob } from "../../ui/download";
import { Icon } from "../../ui/Icon";
import { useToast } from "../../ui/Toasts";
import { ExportDialog } from "../sap/ExportDialog";

export const saveSapFile = (r: Pick<ExportResult, "bytes" | "fileName">) =>
  downloadBlob(new Blob([r.bytes as BlobPart], { type: REQUEST_MIME }), r.fileName);

/** Create in SAP: pick system and parts, the request file for create_in_sap.vbs is downloaded. */
export function CreateInSapDialog({
  system,
  onClose,
  onDone,
}: {
  system: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  return (
    <ExportDialog
      initialSystem={system}
      format="script"
      onClose={onClose}
      onDone={(r) => {
        saveSapFile(r);
        toast("success", t("sap.createdToast", { count: r.parts.length, file: r.fileName }));
        onDone();
      }}
    />
  );
}

export function PartsSapBar({
  ready,
  waiting,
  onChanged,
}: {
  /** the SAP systems of the parts that are Ready for SAP (one entry per part) */
  ready: string[];
  /** parts sent in a file whose result is not back yet */
  waiting: number;
  onChanged: () => void;
}) {
  const { can } = useApp();
  const [creating, setCreating] = useState(false);
  return (
    <div className="parts-sap-bar" data-testid="parts-sap-bar">
      <a className="step-box tile" href={hrefFor("sap-monitor")} data-testid="open-monitor">
        <Icon name="activity" size={20} />
        <strong>{waiting ? t("excel.waiting", { count: waiting }) : t("excel.noneWaiting")}</strong>
        <span className="step-box-go">{t("excel.openMonitor")}</span>
      </a>
      {!ready.length ? null : can("sap.create") ? (
        <button type="button" className="btn" onClick={() => setCreating(true)}>
          <Icon name="download" size={14} />
          {t("excel.createFile", { count: ready.length })}
        </button>
      ) : (
        <p className="hint">{t("excel.noRight", { right: permissionLabel("sap.create") })}</p>
      )}
      {creating ? (
        <CreateInSapDialog system={ready[0] ?? "P50"} onClose={() => setCreating(false)} onDone={onChanged} />
      ) : null}
    </div>
  );
}
