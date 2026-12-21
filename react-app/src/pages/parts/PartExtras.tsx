/** Remarks log and attachments of one part (M3.5). */
import { useCallback, useEffect, useRef, useState } from "react";
import { useConfirm } from "../../ui/Confirm";
import { useApp } from "../../app/AppContext";
import { ATTACHMENT_KINDS, type AttachmentKind } from "../../domain/schema";
import type { RecordOf } from "../../domain/types";
import { t, type TextKey } from "../../i18n/t";
import { ConflictError, ValidationError } from "../../repositories/errors";
import {
  ACCEPT,
  addAttachment,
  attachmentBytes,
  listAttachments,
  removeAttachment,
  type Attachment,
} from "../../services/attachment-service";
import { addRemark, canRemark, MAX_REMARK, parseRemarks } from "../../services/remarks-service";
import { downloadBlob } from "../../ui/download";
import { Icon } from "../../ui/Icon";
import { Panel } from "../../ui/kit";
import { useToast } from "../../ui/Toasts";

type Part = RecordOf<"parts">;
const errText = (e: unknown) =>
  e instanceof ValidationError
    ? e.issues.map((i) => i.message).join(" ")
    : e instanceof ConflictError
      ? t("parts.conflict")
      : null;

export function RemarksPanel({ part, onChanged }: { part: Part; onChanged: (p: Part) => void }) {
  const { ds, can, access } = useApp();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const list = parseRemarks(part.remarks);
  return (
    <Panel title={t("rem.title", { count: list.length })} icon="edit">
      {list.length ? (
        <ul className="rem-list" data-testid="remarks">
          {list.map((r, i) => (
            <li key={i}>
              {r.by ? <span className="rem-meta">{t("rem.meta", { date: r.date, by: r.by })}</span> : null}
              <span>{r.text}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hint">{t("rem.none")}</p>
      )}
      {canRemark(can) ? (
        <form
          className="rem-add"
          onSubmit={(e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            addRemark(ds, part, text, { user: access.email, can })
              .then((p) => {
                setText("");
                onChanged(p);
              })
              .catch((err: unknown) => {
                const m = errText(err);
                if (m === null) throw err;
                setError(m);
              })
              .finally(() => setBusy(false));
          }}
        >
          <label htmlFor="rem-text" className="sr-only">
            {t("rem.add")}
          </label>
          <textarea
            id="rem-text"
            className="input"
            rows={2}
            maxLength={MAX_REMARK + 50}
            placeholder={t("rem.placeholder")}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button type="submit" className="btn btn-sm" disabled={busy || !text.trim()}>
            <Icon name="plus" size={14} />
            {t("rem.add")}
          </button>
          {error ? (
            <span className="error" role="alert">
              {error}
            </span>
          ) : null}
        </form>
      ) : null}
    </Panel>
  );
}

const size = (n: number) =>
  n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`;

export function AttachmentsPanel({ part }: { part: Part }) {
  const { ds, can } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const [rows, setRows] = useState<Attachment[] | null>(null);
  const [kind, setKind] = useState<AttachmentKind>("datasheet");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const reload = useCallback(() => listAttachments(ds, part.id).then(setRows), [ds, part.id]);
  useEffect(() => {
    void reload();
  }, [reload]);
  const editable = can("parts.edit") && part.status !== "cancelled";

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setError("");
    const msgs: string[] = [];
    for (const f of Array.from(files)) {
      try {
        await addAttachment(
          ds,
          part,
          { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) },
          kind,
          can,
        );
        toast("success", t("att.added", { name: f.name }));
      } catch (e) {
        const m = errText(e);
        if (m === null) throw e;
        msgs.push(`${f.name}: ${m}`);
      }
    }
    setError(msgs.join(" "));
    if (input.current) input.current.value = "";
    await reload();
    setBusy(false);
  }

  return (
    <Panel title={t("att.title", { count: rows?.length ?? 0 })} icon="folder">
      {rows && rows.length ? (
        <ul className="att-list" data-testid="attachments">
          {rows.map((a) => (
            <li key={a.id}>
              <button
                type="button"
                className="link-btn"
                onClick={() =>
                  void attachmentBytes(ds, a.id).then((f) =>
                    downloadBlob(new Blob([f.bytes as BlobPart], { type: f.mime }), f.name),
                  )
                }
              >
                <Icon name="download" size={14} />
                {a.file_name}
              </button>
              <span className="chip neutral">{t(`att.kind.${a.kind}` as TextKey)}</span>
              <span className="hint">
                {t("att.meta", {
                  size: size(a.size),
                  by: a.created_by ?? "",
                  at: String(a.created_at ?? "").slice(0, 10),
                })}
              </span>
              {editable ? (
                <button
                  type="button"
                  className="btn-icon"
                  aria-label={t("att.remove", { name: a.file_name })}
                  onClick={async () => {
                    const msg = t("att.removeConfirm", { name: a.file_name });
                    if (!(await confirm({ message: msg, action: t("common.remove"), danger: true }))) return;
                    void removeAttachment(ds, part, a, can).then(reload);
                  }}
                >
                  <Icon name="trash" size={14} />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="hint">{rows ? t("att.none") : t("common.loading")}</p>
      )}
      {editable ? (
        <div className="att-add">
          <label htmlFor="att-kind" className="sr-only">
            {t("att.kindLabel")}
          </label>
          <select
            id="att-kind"
            className="input"
            value={kind}
            onChange={(e) => setKind(e.target.value as AttachmentKind)}
          >
            {ATTACHMENT_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`att.kind.${k}` as TextKey)}
              </option>
            ))}
          </select>
          <label className="btn btn-sm" htmlFor="att-file">
            <Icon name="plus" size={14} />
            {busy ? t("common.saving") : t("att.add")}
          </label>
          <input
            ref={input}
            id="att-file"
            className="sr-only"
            type="file"
            multiple
            accept={ACCEPT}
            disabled={busy}
            onChange={(e) => void upload(e.target.files)}
          />
          <span className="hint">{t("att.hint")}</span>
          {error ? (
            <span className="error" role="alert">
              {error}
            </span>
          ) : null}
        </div>
      ) : null}
    </Panel>
  );
}
