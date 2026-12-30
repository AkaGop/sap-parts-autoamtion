/**
 * What a missing part cost (decision 130): the cases people record, hours per machine, the reasons, and what was missing
 * more than once. A click on a figure shows its cases; a click on a case opens it.
 */
import { useMemo, useState } from "react";
import { useApp } from "../../app/AppContext";
import type { ListPart } from "../../domain/list-stats";
import {
  again,
  hoursLost,
  machineKey,
  MISSING_REASONS,
  openFields,
  partKey,
  perMachine,
  perReason,
  type MissingDraft,
  type MissingReason,
  type SavedMissing,
} from "../../domain/missing-part";
import { SCHEMA } from "../../domain/schema";
import { t } from "../../i18n/t";
import { ConflictError } from "../../repositories/errors";
import { removeMissing, saveMissing } from "../../services/missing-part-service";
import { useConfirm } from "../../ui/Confirm";
import { Dialog, Field } from "../../ui/Dialog";
import { errorText } from "../../ui/errors";
import { Icon } from "../../ui/Icon";
import { useToast } from "../../ui/Toasts";
import { partName, Tile, TopBars } from "./figure-kit";
import { missingTable } from "./missing-table";
import { showCell, StatTableView } from "./StatTableView";

/** newest first; the Excel has all of them */
const SHOWN = 100;

export function MissingParts({
  cases,
  parts,
  day,
  reload,
}: {
  /** the cases of the filter, newest first */
  cases: readonly SavedMissing[];
  /** all spare parts, to choose from */
  parts: readonly ListPart[];
  /** today */
  day: string;
  reload: () => void;
}) {
  const { ds, can } = useApp();
  const [picked, setPicked] = useState<{ title: string; has: (m: SavedMissing) => boolean } | null>(null);
  const [open, setOpen] = useState<SavedMissing | "new" | null>(null);
  const hasList = ds.hasList("missingParts");
  const may = hasList && can("parts.create");
  const reasons = perReason(cases);
  const top = reasons[0];
  const twice = again(cases);
  const reasonName = (r: string) => t(`missing.reason.${r as MissingReason}`);
  const shown = picked ? cases.filter(picked.has) : cases;
  const title = picked ? t("missing.of", { name: picked.title, count: shown.length }) : t("missing.log");
  return (
    <>
      {hasList ? null : (
        <p className="notice" data-testid="missing-missing">
          {t("missing.noList", { list: SCHEMA.missingParts.list })}
        </p>
      )}
      {may ? (
        <p>
          <button type="button" className="btn btn-primary" onClick={() => setOpen("new")}>
            <Icon name="plus" size={14} />
            {t("missing.add")}
          </button>
        </p>
      ) : null}
      <div className="kpi-row" data-testid="stats-tiles">
        <Tile
          id="missing-hours"
          label={t("missing.hours")}
          value={showCell(hoursLost(cases))}
          sub={t("missing.cases", { count: cases.length })}
          onClick={() => setPicked(null)}
        />
        <Tile
          id="missing-reason"
          label={t("missing.top")}
          value={top ? t("missing.times", { count: top.count }) : t("common.dash")}
          sub={top && reasonName(top.key)}
          onClick={top && (() => setPicked({ title: reasonName(top.key), has: (m) => m.reason === top.key }))}
        />
        <Tile
          id="missing-again"
          label={t("missing.again")}
          value={showCell(twice.length)}
          sub={t("missing.againSub")}
          onClick={() =>
            setPicked({ title: t("missing.again"), has: (m) => twice.some((x) => x.key === partKey(m)) })
          }
        />
      </div>
      <div className="dash-grid">
        <TopBars
          testId="stats-missing-machines"
          title={t("missing.machines")}
          format={showCell}
          rows={perMachine(cases)
            .filter((m) => m.hours)
            .map((m) => ({ key: m.key, label: m.name, value: m.hours }))}
          onPick={(key) =>
            setPicked({
              title: cases.find((m) => machineKey(m) === key)!.machine,
              has: (m) => machineKey(m) === key,
            })
          }
        />
        <TopBars
          testId="stats-missing-reasons"
          title={t("missing.reasons")}
          rows={reasons.map((r) => ({ key: r.key, label: reasonName(r.key), value: r.count }))}
          onPick={(key) => setPicked({ title: reasonName(key), has: (m) => m.reason === key })}
        />
        <StatTableView
          table={missingTable(title, shown)}
          wide
          limit={SHOWN}
          hint={may ? t("missing.hint") : hasList ? t("missing.noRight") : undefined}
          onPick={may ? (i) => setOpen(shown[i]!) : undefined}
        />
      </div>
      {open ? (
        <CaseDialog
          seen={open === "new" ? null : open}
          parts={parts}
          machines={cases.map((m) => m.machine)}
          day={day}
          onClose={() => setOpen(null)}
          onSaved={reload}
        />
      ) : null}
    </>
  );
}

function CaseDialog({
  seen,
  parts,
  machines,
  day,
  onClose,
  onSaved,
}: {
  seen: SavedMissing | null;
  parts: readonly ListPart[];
  /** written before */
  machines: readonly string[];
  day: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { ds } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const [d, setD] = useState<MissingDraft>(() =>
    seen
      ? { ...seen, hours: String(seen.hours) }
      : { day, name: "", part: null, machine: "", hours: "", reason: null, solved: null },
  );
  const set = (more: Partial<MissingDraft>) => setD((old) => ({ ...old, ...more }));
  const byName = useMemo(() => {
    const names = new Map<string, ListPart[]>();
    for (const p of parts) {
      const name = partName(p);
      if (name) names.set(name, [...(names.get(name) ?? []), p]);
    }
    return names;
  }, [parts]);
  const places = useMemo(
    () => [...new Set([...parts.map((p) => p.machine), ...machines].filter(Boolean))].sort(),
    [parts, machines],
  );
  /** A part of the list brings its machine; the same name twice says nothing. */
  const choose = (name: string) => {
    const found = byName.get(name);
    const part = found?.length === 1 ? found[0]! : null;
    set({ name, part: part?.id ?? null, ...(part?.machine && !d.machine ? { machine: part.machine } : {}) });
  };

  async function run(work: () => Promise<void>, done: string) {
    try {
      await work();
    } catch (e) {
      if (!(e instanceof ConflictError)) throw e;
      onSaved();
      return t("common.conflict");
    }
    toast("success", done);
    onSaved();
  }
  async function save() {
    const open = openFields(d, day);
    if (open.length)
      return t("risk.open", {
        fields: open.map((f) => t(`missing.field.${f as Exclude<keyof MissingDraft, "part">}`)).join(", "),
      });
    return run(() => saveMissing(ds, d, seen, day), t("missing.saved"));
  }
  async function remove() {
    const message = t("missing.deleteAsk", { part: seen!.name, day: seen!.day });
    if (!(await confirm({ message, action: t("common.delete"), danger: true }))) return;
    try {
      const problem = await run(() => removeMissing(ds, seen!), t("missing.deleted"));
      if (problem) toast("warning", problem);
    } catch (e) {
      toast("error", errorText(e));
    }
    onClose();
  }

  return (
    <Dialog title={t(seen ? "missing.change" : "missing.add")} onClose={onClose} onSubmit={save}>
      <Field label={t("missing.field.day")} htmlFor="missing-day">
        <input
          id="missing-day"
          type="date"
          max={day}
          value={d.day}
          onChange={(e) => set({ day: e.target.value })}
        />
      </Field>
      <Field label={t("missing.field.name")} htmlFor="missing-name" hint={t("missing.nameHint")}>
        <input
          id="missing-name"
          list="missing-parts"
          value={d.name}
          onChange={(e) => choose(e.target.value)}
        />
        <datalist id="missing-parts">
          {[...byName.keys()].map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
      </Field>
      <Field label={t("missing.field.machine")} htmlFor="missing-machine">
        <input
          id="missing-machine"
          list="missing-machines"
          value={d.machine}
          onChange={(e) => set({ machine: e.target.value })}
        />
        <datalist id="missing-machines">
          {places.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
      </Field>
      <Field label={t("missing.field.hours")} htmlFor="missing-hours" hint={t("missing.hoursHint")}>
        <input
          id="missing-hours"
          inputMode="decimal"
          value={d.hours}
          onChange={(e) => set({ hours: e.target.value })}
        />
      </Field>
      <Field label={t("missing.field.reason")} htmlFor="missing-reason">
        <select
          id="missing-reason"
          value={d.reason ?? ""}
          onChange={(e) => set({ reason: (e.target.value || null) as MissingReason | null })}
        >
          <option value="">{t("risk.choose")}</option>
          {MISSING_REASONS.map((r) => (
            <option key={r} value={r}>
              {t(`missing.reason.${r}`)}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t("missing.field.solved")} htmlFor="missing-solved">
        <textarea
          id="missing-solved"
          rows={2}
          value={d.solved ?? ""}
          onChange={(e) => set({ solved: e.target.value })}
        />
      </Field>
      {seen ? (
        <button type="button" className="btn-danger btn-sm" onClick={() => void remove()}>
          {t("missing.delete")}
        </button>
      ) : null}
    </Dialog>
  );
}
