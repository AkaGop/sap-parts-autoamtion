/** "Find a supplier": the same search the app uses for quotes and the supplier field (supplier-match.ts). */
import { useMemo, useState } from "react";
import { SupplierIndex, type SupplierRow } from "../../domain/supplier-match";
import { t } from "../../i18n/t";
import { Panel } from "../../ui/kit";
import type { Row } from "./ref-format";

const SHOW = 8;

export function SupplierTry({ rows }: { rows: Row[] }) {
  const index = useMemo(() => new SupplierIndex(rows as unknown as SupplierRow[]), [rows]);
  const [name, setName] = useState("");
  const [country, setCountry] = useState("");
  const res = name.trim() ? index.best([name], country) : null;
  return (
    <Panel title={t("ref.supTitle")} icon="search">
      <p className="hint group-sub">{t("ref.supSub")}</p>
      <div className="sup-try-fields">
        <div className="field">
          <label htmlFor="sup-try-name">{t("ref.supName")}</label>
          <input id="sup-try-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field sup-try-country">
          <label htmlFor="sup-try-country">{t("ref.supCountry")}</label>
          <input
            id="sup-try-country"
            maxLength={2}
            value={country}
            onChange={(e) => setCountry(e.target.value)}
          />
        </div>
      </div>
      {res ? (
        <div aria-live="polite" data-testid="sup-try-result">
          <p className={res.match ? "notice" : "hint"}>
            {res.match
              ? t("ref.supMatch", { label: SupplierIndex.label(res.match) })
              : res.candidates.length
                ? t("ref.supChoose", { count: res.candidates.length })
                : t("ref.supNone")}
          </p>
          {res.candidates.length ? (
            <ul className="sup-cands">
              {res.candidates.slice(0, SHOW).map((c) => (
                <li key={c.rec.no}>
                  <span className="chip neutral">{c.score}</span>{" "}
                  <span className="mono">{SupplierIndex.label(c.rec)}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </Panel>
  );
}
