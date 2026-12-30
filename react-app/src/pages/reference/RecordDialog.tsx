/** Add / edit one reference row; the form is built from the schema fields (+ fixed lists from reference-config). */
import { useState } from "react";
import { refTable, type RefEntity } from "../../domain/reference-config";
import { SCHEMA, type FieldDef } from "../../domain/schema";
import { t } from "../../i18n/t";
import { Dialog, Field } from "../../ui/Dialog";
import { formToValue, valueToForm, type Row } from "./ref-format";

export function RecordDialog({
  entity,
  row,
  onClose,
  onSave,
}: {
  entity: RefEntity;
  row?: Row;
  onClose: () => void;
  onSave: (data: Record<string, unknown>) => Promise<string | void>;
}) {
  const def = SCHEMA[entity];
  const fields = Object.entries(def.fields as Record<string, FieldDef>);
  const options = refTable(entity)?.options ?? {};
  const [f, setF] = useState<Record<string, string | boolean>>(() =>
    Object.fromEntries(fields.map(([k, d]) => [k, valueToForm(d, row?.[k])])),
  );
  const set = (k: string, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));
  const name = row ? String(row[def.title] ?? "") : "";

  return (
    <Dialog
      title={row ? t("ref.editTitle", { name }) : t("ref.addTitle", { list: def.label })}
      submitLabel={row ? t("common.saveShort") : t("common.add")}
      onClose={onClose}
      onSubmit={() => onSave(Object.fromEntries(fields.map(([k, d]) => [k, formToValue(d, f[k] ?? "")])))}
    >
      {fields.map(([k, d], i) => {
        const id = `ref-${k}`;
        const label = d.required ? t("ref.required", { label: d.label }) : d.label;
        if (d.type === "bool")
          return (
            <label key={k} className="check user-active">
              <input type="checkbox" checked={Boolean(f[k])} onChange={(e) => set(k, e.target.checked)} />
              {d.label}
            </label>
          );
        const list = d.choices ?? options[k];
        return (
          <Field key={k} label={label} htmlFor={id} hint={d.type === "list" ? t("ref.listHint") : d.help}>
            {list ? (
              <select id={id} value={String(f[k] ?? "")} onChange={(e) => set(k, e.target.value)}>
                <option value="">{t("ref.choose")}</option>
                {list.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id={id}
                autoFocus={i === 0}
                type={d.type === "date" ? "date" : "text"}
                inputMode={d.type === "number" ? "decimal" : undefined}
                maxLength={d.max}
                value={String(f[k] ?? "")}
                onChange={(e) => set(k, e.target.value)}
              />
            )}
          </Field>
        );
      })}
    </Dialog>
  );
}
