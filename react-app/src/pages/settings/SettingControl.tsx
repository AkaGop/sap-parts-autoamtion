/** One input per setting kind: switch, choice, boxes to tick. */
import type { SettingDef, SettingValue } from "../../domain/settings-registry";
import { t, type TextKey } from "../../i18n/t";

const label = (key: string) => t(`setting.${key}.label` as TextKey);
const option = (o: string) => t(`option.${o}` as TextKey);

export function SettingControl({
  def,
  value,
  onChange,
  disabled,
  describedBy,
}: {
  def: SettingDef;
  value: SettingValue;
  onChange: (v: SettingValue) => void;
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
    case "list":
      return (
        <div className="check-list" role="group" aria-label={label(def.key)} aria-describedby={describedBy}>
          {def.options.map((o) => {
            const list = Array.isArray(value) ? value : [];
            return (
              <label key={o} className="check">
                <input
                  type="checkbox"
                  checked={list.includes(o)}
                  disabled={disabled}
                  onChange={(e) =>
                    onChange(
                      e.target.checked
                        ? def.options.filter((x) => x === o || list.includes(x))
                        : list.filter((x) => x !== o),
                    )
                  }
                />
                {option(o)}
              </label>
            );
          })}
        </div>
      );
  }
}
