/**
 * The parts with a long delivery and no minimum stock, and what the team decided about each one (decision 130). A click on
 * a part opens the questions. Without the list SAP_RiskDecisions the parts still show, and it is said what is missing.
 */
import { useMemo, useState } from "react";
import { useApp } from "../../app/AppContext";
import type { ListPart } from "../../domain/list-stats";
import {
  cleanDecision,
  openAnswers,
  RISK_ACTIONS,
  type RiskAction,
  type RiskDecision,
} from "../../domain/risk-decision";
import { SCHEMA } from "../../domain/schema";
import { t } from "../../i18n/t";
import { ConflictError } from "../../repositories/errors";
import { saveDecision } from "../../services/risk-service";
import type { StatTable } from "../../services/stats-service";
import { Dialog, Field } from "../../ui/Dialog";
import { SegFilter } from "../../ui/SegFilter";
import { useToast } from "../../ui/Toasts";
import { useLoad } from "../../ui/useLoad";
import { euro, nameOf, partName } from "./figure-kit";
import { showCell, StatTableView } from "./StatTableView";

/** more than a person can go through in one go; the Excel has all of them */
const SHOWN = 100;

export function RiskList({
  parts,
  table,
  reload,
}: {
  /** the rows of the table */
  parts: readonly ListPart[];
  table: StatTable;
  reload: () => void;
}) {
  const { ds, can } = useApp();
  const [part, setPart] = useState<ListPart | null>(null);
  const hasList = ds.hasList("riskDecisions");
  const may = hasList && can("risks.decide");
  return (
    <>
      {hasList ? null : (
        <p className="notice" data-testid="risks-missing">
          {t("risk.missing", { list: SCHEMA.riskDecisions.list })}
        </p>
      )}
      <StatTableView
        table={table}
        wide
        limit={SHOWN}
        hint={may ? t("risk.hint") : hasList ? t("risk.noRight") : undefined}
        onPick={may ? (i) => setPart(parts[i]!) : undefined}
      />
      {part ? <DecisionDialog part={part} onClose={() => setPart(null)} onSaved={reload} /> : null}
    </>
  );
}

const EMPTY: RiskDecision = { stops: null, action: null, who: null, until: null, done: false, note: null };

function DecisionDialog({
  part,
  onClose,
  onSaved,
}: {
  part: ListPart;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { ds } = useApp();
  const toast = useToast();
  const [d, setD] = useState<RiskDecision>(() => (part.decision ? cleanDecision(part.decision) : EMPTY));
  const people = useLoad(async () => (await ds.repo("users").all()).map((u) => u.name), [ds]);
  const names = useMemo(() => [...new Set(people.data ?? [])].sort(), [people.data]);
  const set = (more: Partial<RiskDecision>) => setD((old) => ({ ...old, ...more }));
  const works = d.stops === true && d.action !== null && d.action !== "accept";

  async function save() {
    const open = openAnswers(d);
    if (open.length) return t("risk.open", { fields: open.map((f) => t(`risk.field.${f}`)).join(", ") });
    try {
      await saveDecision(ds, { id: part.id, name: partName(part) }, d, part.decision);
    } catch (e) {
      if (!(e instanceof ConflictError)) throw e;
      onSaved();
      return t("common.conflict");
    }
    toast("success", t("risk.saved", { part: partName(part) }));
    onSaved();
  }

  return (
    <Dialog title={partName(part)} onClose={onClose} onSubmit={save}>
      <p className="hint group-sub">
        {t("risk.about", {
          machine: nameOf(part.machine),
          days: showCell(part.days),
          supplier: nameOf(part.supplier),
          cost: part.order === null ? t("common.dash") : euro(part.order),
        })}
      </p>
      <div className="field">
        <span className="field-label">{t("risk.field.stops")}</span>
        <SegFilter<"" | "yes" | "no">
          name="risk-stops"
          label={t("risk.field.stops")}
          value={d.stops === null ? "" : d.stops ? "yes" : "no"}
          options={[
            { value: "yes", label: t("common.yes") },
            { value: "no", label: t("common.no") },
          ]}
          onChange={(v) => set({ stops: v === "yes" })}
        />
      </div>
      {d.stops ? (
        <>
          <Field label={t("risk.field.action")} htmlFor="risk-action">
            <select
              id="risk-action"
              value={d.action ?? ""}
              onChange={(e) => set({ action: (e.target.value || null) as RiskAction | null })}
            >
              <option value="">{t("risk.choose")}</option>
              {RISK_ACTIONS.map((a) => (
                <option key={a} value={a}>
                  {t(`risk.action.${a}`)}
                </option>
              ))}
            </select>
          </Field>
          {d.action === "accept" ? <p className="hint">{t("risk.acceptHint")}</p> : null}
          <Field label={t("risk.field.who")} htmlFor="risk-who">
            <input
              id="risk-who"
              list="risk-people"
              value={d.who ?? ""}
              onChange={(e) => set({ who: e.target.value })}
            />
            <datalist id="risk-people">
              {names.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </Field>
        </>
      ) : null}
      {works ? (
        <>
          <Field label={t("risk.field.until")} htmlFor="risk-until">
            <input
              id="risk-until"
              type="date"
              value={d.until ?? ""}
              onChange={(e) => set({ until: e.target.value })}
            />
          </Field>
          <label className="check">
            <input type="checkbox" checked={!!d.done} onChange={(e) => set({ done: e.target.checked })} />
            <span>{t("risk.field.done")}</span>
          </label>
        </>
      ) : null}
      <Field label={t("risk.field.note")} htmlFor="risk-note">
        <textarea
          id="risk-note"
          rows={2}
          value={d.note ?? ""}
          onChange={(e) => set({ note: e.target.value })}
        />
      </Field>
    </Dialog>
  );
}
