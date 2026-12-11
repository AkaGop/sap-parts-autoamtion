/**
 * Excel workflow (M9.2, decision 85): Create in SAP and the results file on the Parts page, because the SAP hand-over
 * page is not in the menu then. Since M9.3 it is step 4 of the Excel steps (compact: no long drop hint). The same dialogs and services as SAP hand-over (M8.2).
 */
import { useState } from "react";
import { useApp } from "../../app/AppContext";
import { SCRIPT_VERSION } from "../../domain/sap-request";
import { t } from "../../i18n/t";
import { REQUEST_MIME } from "../../services/sap-export-service";
import { previewResults, type ResultPreview } from "../../services/sap-results-service";
import { downloadBlob } from "../../ui/download";
import { DropZone } from "../../ui/DropZone";
import { Icon } from "../../ui/Icon";
import { useToast } from "../../ui/Toasts";
import { errorText } from "../../ui/useLoad";
import { ExportDialog } from "../sap/ExportDialog";
import { ImportResultsDialog } from "../sap/ResultDialogs";

const SCRIPT_URL = "sap-script/create_in_sap.vbs";

/** Create in SAP: pick system and parts, the request file for create_in_sap.vbs is downloaded. */
export function CreateInSapDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  return (
    <ExportDialog
      initialSystem="P50"
      format="script"
      onClose={onClose}
      onDone={(r) => {
        downloadBlob(new Blob([r.bytes as BlobPart], { type: REQUEST_MIME }), r.fileName);
        toast("success", t("sap.createdToast", { count: r.parts.length, file: r.fileName }));
        onDone();
      }}
    />
  );
}

/** Tab "With SAP": Create in SAP, the SAP script, and the drop box for the results file. */
export function PartsSapBar({ onChanged, compact = false }: { onChanged: () => void; compact?: boolean }) {
  const { ds, can } = useApp();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [reading, setReading] = useState(false);
  const [importing, setImporting] = useState<{
    name: string;
    bytes: Uint8Array;
    preview: ResultPreview;
  } | null>(null);

  async function readResults(files: File[]) {
    const f = files[0];
    if (!f) return;
    setReading(true);
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      setImporting({ name: f.name, bytes, preview: await previewResults(ds, bytes) });
    } catch (e) {
      toast("error", errorText(e));
    } finally {
      setReading(false);
    }
  }

  if (!can("sap.create")) return null;
  return (
    <div className="parts-sap-bar" data-testid="parts-sap-bar">
      <div className="parts-count-row">
        <button type="button" className="btn btn-sm btn-primary" onClick={() => setCreating(true)}>
          <Icon name="move" size={14} />
          {t("sap.create")}
        </button>
        <a
          className="btn btn-sm"
          href={SCRIPT_URL}
          download="create_in_sap.vbs"
          title={t("sap.getScriptTitle", { version: SCRIPT_VERSION })}
        >
          <Icon name="download" size={14} />
          {t("sap.getScript", { version: SCRIPT_VERSION })}
        </a>
      </div>
      <DropZone
        id="parts-result-file"
        testId="parts-result-drop"
        title={reading ? t("sap.reading") : t("sap.dropTitle")}
        hint={compact ? undefined : t("sap.dropHint")}
        chooseLabel={t("sap.chooseResults")}
        accept=".xlsx,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/plain"
        busy={reading}
        onFiles={readResults}
      />
      {creating ? <CreateInSapDialog onClose={() => setCreating(false)} onDone={onChanged} /> : null}
      {importing ? (
        <ImportResultsDialog
          fileName={importing.name}
          bytes={importing.bytes}
          preview={importing.preview}
          onClose={() => setImporting(null)}
          onDone={(r) => {
            toast("success", t("sap.importedToast", { created: r.created.length, failed: r.failed.length }));
            onChanged();
          }}
        />
      ) : null}
    </div>
  );
}
