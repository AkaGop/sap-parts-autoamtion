/** One part, read-only (M3.1). The editable form with live checks replaces this in M3.2. */
import { useEffect, useState } from "react";
import { useApp } from "../../app/AppContext";
import { SCHEMA, type FieldDef } from "../../domain/schema";
import type { RecordOf } from "../../domain/types";
import { t } from "../../i18n/t";
import { hrefFor } from "../../shell/routes";
import { Icon } from "../../ui/Icon";
import { Empty, PageHead, Panel } from "../../ui/kit";
import { partCell, STATUS_CHIP, statusLabel } from "./part-format";

const FIELDS = Object.entries(SCHEMA.parts.fields as Record<string, FieldDef>);

export function PartDetail({ id }: { id: string }) {
  const { ds } = useApp();
  const [part, setPart] = useState<RecordOf<"parts"> | null | undefined>(undefined);
  useEffect(() => {
    void ds
      .repo("parts")
      .get(id)
      .then((p) => setPart(p));
  }, [ds, id]);

  const back = (
    <a className="btn btn-sm" href={hrefFor("parts")}>
      <Icon name="chevron_left" size={14} />
      {t("parts.back")}
    </a>
  );
  if (part === undefined) return <p className="hint">{t("common.loading")}</p>;
  if (part === null)
    return (
      <>
        <PageHead title={t("nav.parts")}>{back}</PageHead>
        <Empty icon="search" title={t("parts.notFound", { id })} />
      </>
    );
  const row = part as unknown as Record<string, unknown>;
  return (
    <>
      <PageHead title={part.desc_en || id} sub={id}>
        <span className={`chip ${STATUS_CHIP[part.status as keyof typeof STATUS_CHIP]}`}>
          {statusLabel(part.status)}
        </span>
        {back}
      </PageHead>
      <Panel title={t("parts.details")} icon="grid">
        <p className="notice">{t("parts.formComing")}</p>
        <dl className="part-dl">
          {FIELDS.filter(([k]) => row[k] !== null && row[k] !== undefined && row[k] !== "").map(([k, d]) => (
            <div key={k} className="part-dl-row">
              <dt>{d.label}</dt>
              <dd>{typeof row[k] === "object" ? JSON.stringify(row[k]) : partCell(k, d.type, row[k])}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    </>
  );
}
