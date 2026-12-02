/**
 * Part attachments (M3.5): datasheets, photos, drawings. Local mode keeps the file (base64) in the browser
 * database; the audit log only gets name and size. Rules (decision 57): allowed file types only, max. 10 MB per
 * file, max. 20 files per part, right parts.edit, not on cancelled parts.
 */
import { ATTACHMENT_KINDS } from "../domain/schema";
import type { Permission } from "../domain/permissions";
import type { RecordOf } from "../domain/types";
import { ValidationError } from "../repositories/errors";
import type { DataService } from "./data-service";

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_FILES_PER_PART = 20;
/** Extension -> file type. Executables, scripts and HTML are refused. */
export const ALLOWED_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  tif: "image/tiff",
  tiff: "image/tiff",
  bmp: "image/bmp",
  dwg: "application/acad",
  dxf: "image/vnd.dxf",
  step: "application/step",
  stp: "application/step",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
  csv: "text/csv",
  txt: "text/plain",
  msg: "application/vnd.ms-outlook",
  eml: "message/rfc822",
  zip: "application/zip",
};
export const ACCEPT = Object.keys(ALLOWED_TYPES)
  .map((e) => `.${e}`)
  .join(",");

export type Attachment = RecordOf<"attachments">;

/** "C:\\fakepath\\Data sheet<1>.PDF" -> "Data sheet_1_.PDF": no path, no characters SharePoint refuses. */
export function cleanFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const clean = base
    // eslint-disable-next-line no-control-regex -- control characters are refused by SharePoint
    .replace(/[\u0000-\u001f"*:<>?|#%]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "");
  if (clean.length <= 200) return clean;
  const dot = clean.lastIndexOf(".");
  const ext = dot > 0 ? clean.slice(dot) : "";
  return clean.slice(0, 200 - ext.length) + ext;
}

const extOf = (name: string) => (name.includes(".") ? name.split(".").pop()!.toLowerCase() : "");

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
export function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Attachments of a part, newest first, without the file content. */
export async function listAttachments(ds: DataService, partId: string): Promise<Attachment[]> {
  const rows = await ds.repo("attachments").all({ part_id: partId } as never);
  return rows
    .map((r) => ({ ...r, content: null }))
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}

export async function attachmentBytes(
  ds: DataService,
  id: string,
): Promise<{ name: string; mime: string; bytes: Uint8Array }> {
  const a = await ds.repo("attachments").get(id);
  if (!a?.content) throw new Error("File not found");
  return { name: a.file_name, mime: a.mime ?? "application/octet-stream", bytes: fromBase64(a.content) };
}

function guard(part: RecordOf<"parts">, can: (p: Permission) => boolean) {
  if (!can("parts.edit"))
    throw new ValidationError("attachments", [
      { field: "part_id", message: 'You do not have the right "parts.edit"' },
    ]);
  if (part.status === "cancelled")
    throw new ValidationError("attachments", [
      { field: "part_id", message: "A cancelled part gets no new files" },
    ]);
}

export async function addAttachment(
  ds: DataService,
  part: RecordOf<"parts">,
  file: { name: string; bytes: Uint8Array },
  kind: string,
  can: (p: Permission) => boolean,
): Promise<Attachment> {
  guard(part, can);
  const name = cleanFileName(file.name);
  const ext = extOf(name);
  const issues: { field: string; message: string }[] = [];
  if (!name || !ext)
    issues.push({ field: "file_name", message: "The file needs a name with an extension (.pdf, .jpg ...)" });
  else if (!ALLOWED_TYPES[ext])
    issues.push({
      field: "file_name",
      message: `.${ext} files are not allowed. Allowed: ${Object.keys(ALLOWED_TYPES).join(", ")}`,
    });
  if (!file.bytes.length) issues.push({ field: "size", message: "The file is empty" });
  if (file.bytes.length > MAX_FILE_BYTES)
    issues.push({
      field: "size",
      message: `The file is ${(file.bytes.length / 1048576).toFixed(1)} MB - max. 10 MB`,
    });
  if (!ATTACHMENT_KINDS.includes(kind as never))
    issues.push({ field: "kind", message: "Choose what the file is" });
  const count = await ds.repo("attachments").count({ part_id: part.id } as never);
  if (count >= MAX_FILES_PER_PART)
    issues.push({ field: "part_id", message: `A part has at most ${MAX_FILES_PER_PART} files` });
  if (issues.length) throw new ValidationError("attachments", issues);
  const row = await ds.repo("attachments").create({
    part_id: part.id,
    file_name: name,
    kind,
    mime: ALLOWED_TYPES[ext],
    size: file.bytes.length,
    content: toBase64(file.bytes),
    file_ref: null,
  } as never);
  return { ...row, content: null };
}

export async function removeAttachment(
  ds: DataService,
  part: RecordOf<"parts">,
  att: Attachment,
  can: (p: Permission) => boolean,
): Promise<void> {
  guard(part, can);
  if (att.part_id !== part.id) throw new Error("The file belongs to another part");
  await ds.repo("attachments").remove(att.id, att.version);
}
