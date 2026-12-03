/** New part: a short English description and the SAP system; everything else is filled on the part form. */
import { useState } from "react";
import { useApp } from "../../app/AppContext";
import { SAP_SYSTEMS } from "../../domain/schema";
import { t } from "../../i18n/t";
import { ValidationError } from "../../repositories/errors";
import { createPart } from "../../services/parts-service";
import { Dialog, Field } from "../../ui/Dialog";

export function NewPartDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (id: string, name: string) => void;
}) {
  const { ds } = useApp();
  const [desc, setDesc] = useState("");
  const [system, setSystem] = useState("P50");
  return (
    <Dialog
      title={t("parts.newTitle")}
      submitLabel={t("parts.create")}
      onClose={onClose}
      onSubmit={async () => {
        try {
          const p = await createPart(ds, { desc_en: desc, sap_system: system });
          onCreated(p.id, p.desc_en ?? "");
        } catch (e) {
          if (e instanceof ValidationError) return e.issues.map((i) => i.message).join(" ");
          throw e;
        }
      }}
    >
      <Field
        label={t("parts.descEn")}
        hint={t("parts.descHint", { count: desc.trim().length })}
        htmlFor="new-desc"
      >
        <input
          id="new-desc"
          autoFocus
          maxLength={60}
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
        />
      </Field>
      <Field label={t("parts.system")} hint={t("parts.systemHint")} htmlFor="new-system">
        <select id="new-system" value={system} onChange={(e) => setSystem(e.target.value)}>
          {SAP_SYSTEMS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </Field>
    </Dialog>
  );
}
