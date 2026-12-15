/** The tools above the parts list: search, All / My parts, Filters (n), Columns with the saved views (M7.6). */
import { DEFAULT_QUERY, PART_COLUMNS, type PartQuery, type SavedView } from "../../domain/part-list";
import { SAP_SYSTEMS } from "../../domain/schema";
import { t } from "../../i18n/t";
import { Icon } from "../../ui/Icon";
import { Popover } from "../../ui/Popover";
import { SegFilter } from "../../ui/SegFilter";

/** How many filters (not search / My parts) are on: the number on the Filters button. */
export const activeFilterCount = (q: PartQuery) =>
  [q.sapSystem, q.materialGroup, q.showCancelled].filter(Boolean).length;

export function PartsToolbar({
  q,
  set,
  setQ,
  groups,
  views,
  onDeleteView,
  onSaveView,
}: {
  q: PartQuery;
  set: (patch: Partial<PartQuery>) => void;
  setQ: (q: PartQuery) => void;
  groups: readonly string[];
  views: readonly SavedView[];
  onDeleteView: (name: string) => void;
  onSaveView: () => void;
}) {
  const activeFilters = activeFilterCount(q);
  const filtered = q.search || activeFilters || q.mine;
  const cols = q.columns.filter((k) => PART_COLUMNS.some((c) => c.key === k));
  return (
    <div className="parts-tools">
      <input
        type="search"
        className="profile-search"
        aria-label={t("parts.search")}
        placeholder={t("parts.search")}
        value={q.search}
        onChange={(e) => set({ search: e.target.value })}
      />
      <SegFilter
        name="parts-scope"
        label={t("parts.scope")}
        value={q.mine ? "mine" : "all"}
        onChange={(v) => set({ mine: v === "mine" })}
        options={[
          { value: "all", label: t("parts.allParts") },
          { value: "mine", label: t("parts.myParts") },
        ]}
      />
      <Popover
        className="col-chooser"
        buttonClass={`btn btn-sm${activeFilters ? " active" : ""}`}
        button={
          <>
            <Icon name="sliders" size={14} />
            {activeFilters ? t("parts.filtersCount", { count: activeFilters }) : t("parts.filters")}
          </>
        }
      >
        <div className="col-list filter-pop">
          <select
            className="input"
            aria-label={t("parts.filterSystem")}
            value={q.sapSystem}
            onChange={(e) => set({ sapSystem: e.target.value })}
          >
            <option value="">{t("parts.allSystems")}</option>
            {SAP_SYSTEMS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            className="input"
            aria-label={t("parts.filterGroup")}
            value={q.materialGroup}
            onChange={(e) => set({ materialGroup: e.target.value })}
          >
            <option value="">{t("parts.allGroups")}</option>
            {groups.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
          <label className="check">
            <input
              type="checkbox"
              checked={q.showCancelled}
              onChange={(e) => set({ showCancelled: e.target.checked })}
            />
            {t("parts.showCancelled")}
          </label>
        </div>
      </Popover>
      {filtered ? (
        <button
          type="button"
          className="btn btn-sm"
          onClick={() =>
            set({ search: "", sapSystem: "", materialGroup: "", mine: false, showCancelled: false })
          }
        >
          {t("parts.clear")}
        </button>
      ) : null}
      <span className="spacer" />
      <Popover
        className="col-chooser"
        buttonClass="btn btn-sm"
        button={
          <>
            <Icon name="grid" size={14} />
            {t("parts.columns", { count: cols.length })}
          </>
        }
      >
        <div className="col-list">
          <fieldset className="plain-fieldset">
            <legend className="sr-only">{t("parts.columnsLegend")}</legend>
            {PART_COLUMNS.map((c) => (
              <label key={c.key} className="check">
                <input
                  type="checkbox"
                  checked={q.columns.includes(c.key)}
                  disabled={c.key === "desc_en"}
                  onChange={(e) =>
                    set({
                      columns: e.target.checked
                        ? PART_COLUMNS.map((x) => x.key).filter((k) => k === c.key || q.columns.includes(k))
                        : q.columns.filter((k) => k !== c.key),
                    })
                  }
                />
                {c.label}
              </label>
            ))}
          </fieldset>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => set({ columns: DEFAULT_QUERY.columns })}
          >
            {t("parts.defaultColumns")}
          </button>
          <div className="views-box">
            <strong>{t("parts.viewsTitle")}</strong>
            {views.length ? (
              <ul className="views-list">
                {views.map((v) => (
                  <li key={v.name}>
                    <button type="button" className="link-btn" data-close onClick={() => setQ(v.query)}>
                      {v.name}
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label={t("parts.deleteView", { name: v.name })}
                      title={t("parts.deleteView", { name: v.name })}
                      onClick={() => onDeleteView(v.name)}
                    >
                      <Icon name="trash" size={13} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="hint">{t("parts.noViews")}</p>
            )}
            <button type="button" className="btn btn-sm" data-close onClick={onSaveView}>
              <Icon name="save" size={14} />
              {t("parts.saveThisView")}
            </button>
          </div>
        </div>
      </Popover>
    </div>
  );
}
