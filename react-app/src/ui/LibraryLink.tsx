/** "Open in SharePoint" for the file of a record; nothing when the file is not in the library. */
import { useApp } from "../app/AppContext";
import type { EntityName } from "../domain/schema";
import { t } from "../i18n/t";
import { useLoad } from "./useLoad";

export function LibraryLink({ entity, id, name }: { entity: EntityName; id: string; name: string }) {
  const { ds } = useApp();
  // a link that cannot be read is only left out: the file can still be downloaded
  const load = useLoad(
    async () => (await ds.library?.link(entity, id).catch(() => null)) ?? null,
    [ds, entity, id],
  );
  return load.data ? (
    <a href={load.data} target="_blank" rel="noreferrer" aria-label={t("library.openFile", { name })}>
      {t("library.open")}
    </a>
  ) : null;
}
