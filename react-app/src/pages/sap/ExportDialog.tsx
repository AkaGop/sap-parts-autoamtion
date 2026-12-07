/**
 * Export for SAP (M5.2, decision 76) and Create in SAP (M8.2, decision 77): pick the SAP system and the parts,
 * then one file - the SP_input_template (export) or the request file for create_in_sap.vbs (create).
 */
import { useEffect, useState } from "react";
import { useApp } from "../../app/AppContext";
import { exportFileName } from "../../domain/sap-export";
import { SAP_SYSTEMS } from "../../domain/schema";
import type { RecordOf } from "../../domain/types";
import { t } from "../../i18n/t";
import { ValidationError } from "../../repositories/errors";
import {
  exportCandidates,
  exportForSap,
  fetchTemplate,
  requestFileName,
  type ExportResult,
  type SendFormat,
} from "../../services/sap-export-service";
import { Dialog, Field } from "../../ui/Dialog";
import { partLabel } from "../parts/part-format";

type Part = RecordOf<"parts">;

export function ExportDialog({
  initialSystem,
  format = "excel",
  onClose,
  onDone,
}: {
  initialSystem: string;
  format?: SendFormat;
  onClose: () => void;
  onDone: (r: ExportResult) => void;
}) {
  const create = format === "script";
  const { ds, can, access } = useApp();
  const [system, setSystem] = useState(initialSystem);
  const [parts, setParts] = useState<Part[] | null>(null);
  const [blocked, setBlocked] = useState("");
  const [pattern, setPattern] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  useEffect(() => {
    let live = true;
    setParts(null);
    void exportCandidates(ds, system).then((c) => {
      if (!live) return;
      setParts(c.parts);
      setBlocked(c.blocked);
      setPattern(c.pattern);
      setPicked(new Set(c.parts.map((p) => p.id)));
    });
    return () => {
      live = false;
    };
  }, [ds, system]);
  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const chosen = (parts ?? []).filter((p) => picked.has(p.id));
  return (
    <Dialog
      title={create ? t("sap.createTitle") : t("sap.exportTitle")}
      submitLabel={
        create
          ? t("sap.createSubmit", { count: chosen.length })
          : t("sap.exportSubmit", { count: chosen.length })
      }
      wide
      onClose={onClose}
      onSubmit={async () => {
        if (blocked) return blocked;
        if (!chosen.length) return t("sap.exportNone");
        try {
          onDone(
            await exportForSap(ds, {
              system,
              partIds: chosen.map((p) => p.id),
              user: access.email || "local",
              can,
              now: new Date(),
              template: fetchTemplate,
              format,
            }),
          );
        } catch (e) {
          if (e instanceof ValidationError) return e.issues.map((i) => i.message).join(" ");
          throw e;
        }
      }}
    >
      <p className="hint">{create ? t("sap.createHint", { system }) : t("sap.exportHint")}</p>
      <Field label={t("parts.system")} htmlFor="ex-system">
        <select id="ex-system" value={system} onChange={(e) => setSystem(e.target.value)}>
          {SAP_SYSTEMS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </Field>
      {create ? (
        <p className={system === "P50" ? "form-warn" : "hint"} data-testid="create-system-note">
          {system === "P50" ? t("sap.createP50") : t("sap.createC48")}
        </p>
      ) : null}
      {blocked ? (
        <div className="form-error" role="alert">
          {blocked}
        </div>
      ) : null}
      {!parts ? (
        <p className="hint">{t("common.loading")}</p>
      ) : !parts.length ? (
        <p className="hint">{t("sap.exportEmpty", { system })}</p>
      ) : (
        <ul className="create-lines export-lines" data-testid="export-parts">
          {parts.map((p) => (
            <li key={p.id}>
              <input
                type="checkbox"
                id={`ex-${p.id}`}
                checked={picked.has(p.id)}
                onChange={() => toggle(p.id)}
              />
              <label htmlFor={`ex-${p.id}`}>
                <strong>{partLabel(p)}</strong>
              </label>
              <span>{p.mfr_part_no}</span>
              <span className="hint">{p.manufacturer_name}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="hint" data-testid="export-file-name">
        {t("sap.exportFile", {
          name: create
            ? requestFileName(new Date(), system)
            : exportFileName(pattern, { date: new Date(), system }),
        })}
      </p>
    </Dialog>
  );
}
