/** Set one field on many selected parts (M3.5, decision 57). */
import { useEffect, useState } from "react";
import { useApp } from "../../app/AppContext";
import { PART_FIELD_DEFS, UNITS } from "../../domain/part-form";
import { t } from "../../i18n/t";
import { ValidationError } from "../../repositories/errors";
import {
  BULK_FIELDS,
  bulkEditParts,
  type BulkField,
  type BulkResult,
} from "../../services/bulk-edit-service";
import { loadPartRules, type PartLists } from "../../services/part-rules";
import { Dialog, Field } from "../../ui/Dialog";

export function BulkEditDialog({
  ids,
  onClose,
  onDone,
}: {
  ids: string[];
  onClose: () => void;
  onDone: (r: BulkResult) => void;
}) {
  const { ds, can } = useApp();
  const [lists, setLists] = useState<PartLists | null>(null);
  // started once; a click before it is done waits for it instead of failing
  const [loading] = useState(() => loadPartRules(ds));
  const [field, setField] = useState<BulkField>("material_group");
  const [value, setValue] = useState<string | boolean>("");
  useEffect(() => {
    void loading.then(setLists);
  }, [loading]);
  const def = PART_FIELD_DEFS[field]!;
  const options =
    field === "material_group"
      ? [...(lists?.materialGroups.keys() ?? [])].sort()
      : field === "base_uom"
        ? UNITS
        : def.choices;

  return (
    <Dialog
      title={t("bulk.title", { count: ids.length })}
      submitLabel={t("bulk.apply", { count: ids.length })}
      onClose={onClose}
      onSubmit={async () => {
        const { rules } = await loading;
        try {
          onDone(await bulkEditParts(ds, ids, field, value, { can, rules }));
        } catch (e) {
          if (e instanceof ValidationError) return e.issues.map((i) => i.message).join(" ");
          throw e;
        }
      }}
    >
      <Field label={t("bulk.field")} htmlFor="bulk-field">
        <select
          id="bulk-field"
          value={field}
          onChange={(e) => {
            const f = e.target.value as BulkField;
            setField(f);
            setValue(PART_FIELD_DEFS[f]!.type === "bool" ? false : "");
          }}
        >
          {BULK_FIELDS.map((f) => (
            <option key={f} value={f}>
              {PART_FIELD_DEFS[f]!.label}
            </option>
          ))}
        </select>
      </Field>
      {def.type === "bool" ? (
        <label className="check">
          <input type="checkbox" checked={value === true} onChange={(e) => setValue(e.target.checked)} />
          {t("bulk.yes", { label: def.label })}
        </label>
      ) : (
        <Field label={t("bulk.value")} hint={t("bulk.hint")} htmlFor="bulk-value">
          {options ? (
            <select id="bulk-value" value={String(value)} onChange={(e) => setValue(e.target.value)}>
              <option value="">{t("bulk.empty")}</option>
              {options.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          ) : (
            <input
              id="bulk-value"
              inputMode={def.type === "number" ? "decimal" : undefined}
              maxLength={def.max}
              value={String(value)}
              onChange={(e) => setValue(e.target.value)}
            />
          )}
        </Field>
      )}
    </Dialog>
  );
}
