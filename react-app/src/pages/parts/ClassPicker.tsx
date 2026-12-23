/**
 * The class field (M9.16): the list opens with the classes that fit the description; typing searches all classes.
 * Arrow keys and Enter pick, Escape closes. The value is the class code, as the checks and SAP need it.
 */
import { useMemo, useState, type InputHTMLAttributes } from "react";
import type { ClassSuggester } from "../../domain/class-suggest";
import { t } from "../../i18n/t";

const SHOWN = 30;

export function ClassPicker({
  value,
  description,
  other,
  classes,
  onPick,
  ...input
}: {
  value: string;
  description: string;
  /** the German text in English, for a part without an English description */
  other: () => string;
  classes: ClassSuggester;
  onPick: (value: string) => void;
} & Pick<
  InputHTMLAttributes<HTMLInputElement>,
  "id" | "disabled" | "aria-label" | "aria-invalid" | "aria-describedby"
>) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const found = useMemo(
    () => (open ? classes.find(value, description, other(), SHOWN) : null),
    // `other` is made anew on every render, its result depends on the same part
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, classes, value, description],
  );
  const hits = found?.hits ?? [];
  // no class has these words: an empty list would only cover the "Did you mean" buttons under the field
  const shown = open && !(found && !found.byDescription && !hits.length);
  const listId = `${input.id}-list`;
  const show = (on: boolean) => {
    setOpen(on);
    setActive(-1);
  };
  const pick = (code: string) => {
    onPick(code);
    show(false);
  };
  const title = !found
    ? ""
    : !found.byDescription
      ? t("classes.found", { count: found.total })
      : hits.length
        ? t("classes.fits")
        : t("classes.noFit");
  return (
    <div className="class-picker">
      <input
        {...input}
        className="input"
        type="text"
        role="combobox"
        aria-expanded={shown}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        placeholder={t("classes.placeholder")}
        value={value}
        onFocus={() => show(true)}
        onClick={() => setOpen(true)}
        onBlur={() => show(false)}
        onChange={(e) => {
          show(true);
          onPick(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) return show(true);
            const step = e.key === "ArrowDown" ? 1 : -1;
            const next = Math.min(Math.max(active + step, 0), hits.length - 1);
            setActive(next);
            document.getElementById(`${listId}-${next}`)?.scrollIntoView?.({ block: "nearest" });
          } else if (e.key === "Enter" && open && active >= 0) {
            e.preventDefault();
            pick(hits[active]!.class_name);
          } else if (e.key === "Escape" && open) {
            e.stopPropagation();
            show(false);
          }
        }}
      />
      {shown ? (
        // the press must not take the focus from the input, or the list closes before the click
        // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- the keyboard is handled in the input
        <div className="class-list" onMouseDown={(e) => e.preventDefault()}>
          <p className="class-list-title">{title}</p>
          <ul id={listId} role="listbox" aria-label={title}>
            {hits.map((c, i) => (
              // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- arrows and Enter: see the input
              <li
                key={c.class_name}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                className={i === active ? "active" : undefined}
                onClick={() => pick(c.class_name)}
              >
                <span>{c.keyword}</span>
                <span className="hint">{c.class_name}</span>
              </li>
            ))}
          </ul>
          <p className="class-list-title">
            {found && found.total > hits.length
              ? t("classes.more", { count: found.total - hits.length })
              : t("classes.search", { count: classes.size })}
          </p>
        </div>
      ) : null}
    </div>
  );
}
