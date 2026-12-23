/**
 * What happens to a text file for the SAP script: saved on the PC. In training it is only shown (M15.4): nothing that
 * SAP could take leaves the training app.
 */
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { t } from "../i18n/t";
import { REQUEST_MIME } from "../services/sap-export-service";
import { Dialog } from "../ui/Dialog";
import { downloadBlob } from "../ui/download";
import { useApp } from "./AppContext";

export interface SapFile {
  fileName: string;
  bytes: Uint8Array;
  mime?: string;
}

const Ctx = createContext<((files: readonly SapFile[]) => void) | null>(null);

export function useSaveSapFiles(): (files: readonly SapFile[]) => void {
  const save = useContext(Ctx);
  if (!save) throw new Error("useSaveSapFiles outside SapFilesProvider");
  return save;
}

export function SapFilesProvider({ children }: { children: ReactNode }) {
  const { ds } = useApp();
  const [shown, setShown] = useState<readonly SapFile[]>([]);
  const save = useCallback(
    (files: readonly SapFile[]) => {
      if (ds.training) return setShown(files);
      for (const f of files)
        downloadBlob(new Blob([f.bytes as BlobPart], { type: f.mime ?? REQUEST_MIME }), f.fileName);
    },
    [ds],
  );
  return (
    <Ctx.Provider value={save}>
      {children}
      {shown.length ? (
        <Dialog title={t("training.file")} wide onClose={() => setShown([])}>
          <p>{t("training.fileText")}</p>
          {shown.map((f) => (
            <section key={f.fileName} aria-label={f.fileName}>
              <h3>{f.fileName}</h3>
              <textarea
                className="training-file"
                readOnly
                rows={12}
                aria-label={f.fileName}
                value={new TextDecoder().decode(f.bytes)}
              />
            </section>
          ))}
        </Dialog>
      ) : null}
    </Ctx.Provider>
  );
}
