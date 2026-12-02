/** One input per setting kind: switch, number, segmented choice, text, template (with preview), list. */
import { useState } from "react";
import type { SettingDef } from "../../domain/settings-registry";
import { t, type TextKey } from "../../i18n/t";

const label = (key: string) => t(`setting.${key}.label` as TextKey);
const option = (o: string) => t(`option.${o}` as TextKey);

/** Example part for the PO text preview. */
const SAMPLE: Record<string, string> = {
  mfr_part_no: "110-0234-01",
  desc_en: "PUMP, DIAPHRAGM",
  desc_de: "PUMPE, MEMBRAN",
  manufacturer_name: "Stepan",
  manufacturer_no: "100245",
  base_uom: "PCS",
  material_group: "3603",
  class_name: "ECL_B_31010300",
  comm_code: "84137030",
  country_origin: "DE",
  moq: "2",
  lines: "DSM; ECP",
};
const placeholder = (tok: string) => `{${tok}}`;

export function previewTemplate(tpl: string) {
  return tpl.replace(/\\n/g, "\n").replace(/\{([a-z_]+)\}/g, (m, k: string) => SAMPLE[k] ?? m);
}

export function SettingControl({
  def,
  value,
  onChange,
  disabled,
  describedBy,
}: {
  def: SettingDef;
  value: unknown;
  onChange: (v: unknown) => void;
  disabled: boolean;
  describedBy: string;
}) {
  const id = `set-${def.key}`;
  switch (def.kind) {
    case "bool":
      return (
        <label className="switch">
          <input
            id={id}
            type="checkbox"
            role="switch"
            aria-labelledby={`${id}-label`}
            checked={value === true}
            disabled={disabled}
            aria-describedby={describedBy}
            onChange={(e) => onChange(e.target.checked)}
          />
          <span aria-hidden="true">{value === true ? t("common.on") : t("common.off")}</span>
        </label>
      );
    case "int":
      return (
        <div className="input-row setting-num">
          <input
            id={id}
            type="number"
            inputMode="numeric"
            min={def.min}
            max={def.max}
            step={1}
            value={value === null || value === undefined ? "" : String(value)}
            disabled={disabled}
            aria-describedby={describedBy}
            onChange={(e) => {
              const s = e.target.value.trim();
              onChange(s === "" ? null : /^-?\d+$/.test(s) ? Number(s) : s);
            }}
          />
          {def.unit ? <span className="setting-unit">{def.unit}</span> : null}
        </div>
      );
    case "choice":
      return (
        <div className="seg" role="radiogroup" aria-label={label(def.key)} aria-describedby={describedBy}>
          {def.options.map((o) => (
            <label key={o} className="seg-opt">
              <input
                type="radio"
                name={id}
                value={o}
                checked={value === o}
                disabled={disabled}
                onChange={() => onChange(o)}
              />
              <span>{option(o)}</span>
            </label>
          ))}
        </div>
      );
    case "text":
      return def.maxLength > 200 ? (
        <textarea
          id={id}
          rows={2}
          value={String(value ?? "")}
          disabled={disabled}
          aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          id={id}
          type="text"
          className="mono"
          value={String(value ?? "")}
          disabled={disabled}
          aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case "template":
      return (
        <TemplateControl
          def={def}
          id={id}
          value={String(value ?? "")}
          onChange={onChange}
          disabled={disabled}
          describedBy={describedBy}
        />
      );
    case "list":
      return def.options ? (
        <div className="check-list" role="group" aria-label={label(def.key)} aria-describedby={describedBy}>
          {def.options.map((o) => {
            const list = Array.isArray(value) ? (value as string[]) : [];
            return (
              <label key={o} className="check">
                <input
                  type="checkbox"
                  checked={list.includes(o)}
                  disabled={disabled}
                  onChange={(e) =>
                    onChange(
                      e.target.checked
                        ? def.options!.filter((x) => x === o || list.includes(x))
                        : list.filter((x) => x !== o),
                    )
                  }
                />
                {option(o)}
              </label>
            );
          })}
        </div>
      ) : (
        <ListText id={id} value={value} onChange={onChange} disabled={disabled} describedBy={describedBy} />
      );
  }
}

function ListText({
  id,
  value,
  onChange,
  disabled,
  describedBy,
}: {
  id: string;
  value: unknown;
  onChange: (v: unknown) => void;
  disabled: boolean;
  describedBy: string;
}) {
  const joined = Array.isArray(value) ? value.join("; ") : "";
  const [text, setText] = useState(joined);
  // Follow outside changes (discard, reload) without fighting the user's typing.
  const parsed = text
    .split(/[;,\s]+/)
    .filter(Boolean)
    .join("; ");
  if (parsed !== joined && document.activeElement?.id !== id) setText(joined);
  return (
    <input
      id={id}
      type="text"
      className="mono"
      value={text}
      placeholder={t("settings.listHint")}
      disabled={disabled}
      aria-describedby={describedBy}
      onChange={(e) => {
        setText(e.target.value);
        onChange(e.target.value.split(/[;,\s]+/).filter(Boolean));
      }}
    />
  );
}

function TemplateControl({
  def,
  id,
  value,
  onChange,
  disabled,
  describedBy,
}: {
  def: Extract<SettingDef, { kind: "template" }>;
  id: string;
  value: string;
  onChange: (v: unknown) => void;
  disabled: boolean;
  describedBy: string;
}) {
  // Stored like the Python tool: a line break is the two characters \n. Shown as real line breaks.
  const shown = value.replace(/\\n/g, "\n");
  const set = (s: string) => onChange(s.replace(/\r?\n/g, "\\n"));
  return (
    <div className="template-edit">
      <textarea
        id={id}
        rows={3}
        className="mono"
        value={shown}
        disabled={disabled}
        aria-describedby={describedBy}
        onChange={(e) => set(e.target.value)}
      />
      <div className="chip-row" role="group" aria-label={t("settings.tokens")}>
        {def.tokens.map((tok) => (
          <button
            key={tok}
            type="button"
            className="chip neutral token-chip"
            disabled={disabled}
            onClick={() => set(`${shown}{${tok}}`)}
          >
            {placeholder(tok)}
          </button>
        ))}
      </div>
      <div className="template-preview">
        <span className="hint">{t("settings.preview")}</span>
        <pre className="mono">{previewTemplate(value)}</pre>
      </div>
    </div>
  );
}
