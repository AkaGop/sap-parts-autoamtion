/** "Try Use for": type what a user would type and see the SAP text the tool lines produce. */
import { useMemo, useState } from "react";
import { buildToolLines, expandLines, useForProblems, type ToolLineRow } from "../../domain/use-for";
import { t } from "../../i18n/t";
import { Panel } from "../../ui/kit";
import type { Row } from "./ref-format";

export function UseForTry({ rows }: { rows: Row[] }) {
  const allowed = useMemo(() => buildToolLines(rows as unknown as ToolLineRow[]), [rows]);
  const [text, setText] = useState("");
  const codes = text.trim() ? expandLines(text, allowed) : [];
  const problems = useForProblems(codes, allowed);
  return (
    <Panel title={t("ref.tryTitle")} icon="search">
      <p className="hint group-sub">{t("ref.trySub")}</p>
      <div className="field">
        <label htmlFor="use-for-try">{t("ref.tryLabel")}</label>
        <input
          id="use-for-try"
          value={text}
          placeholder={t("ref.tryPlaceholder")}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      {codes.length ? (
        <div className="use-for-result" aria-live="polite">
          <span className="hint">{t("ref.tryResult")}</span>{" "}
          <strong className="mono" data-testid="use-for-text">
            {codes.join(", ")}
          </strong>
          {problems.map((p) => (
            <p key={p} className="form-error" role="alert">
              {p}
            </p>
          ))}
        </div>
      ) : null}
    </Panel>
  );
}
