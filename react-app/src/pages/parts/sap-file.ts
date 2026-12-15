import { REQUEST_MIME, type ExportResult } from "../../services/sap-export-service";
import { downloadBlob } from "../../ui/download";

/** Saves the text file for the SAP script on the PC. */
export const saveSapFile = (r: Pick<ExportResult, "bytes" | "fileName">) =>
  downloadBlob(new Blob([r.bytes as BlobPart], { type: REQUEST_MIME }), r.fileName);
