/** A log on screen (M13.1): the newest entries, older ones on request. Never the whole list at once. */
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "../../app/AppContext";
import type { RecordOf } from "../../domain/types";
import { errorText } from "../../ui/errors";

export const LOG_STEP = 500;

export function useNewest<E extends "audit" | "errors">(entity: E, allowed: boolean) {
  const { ds } = useApp();
  const [rows, setRows] = useState<RecordOf<E>[] | null>(null);
  const [before, setBefore] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** an answer of an earlier start does not belong to this list any more */
  const run = useRef(0);

  const read = useCallback(
    async (from: string | null) => {
      const mine = run.current;
      setBusy(true);
      try {
        const page = await ds.repo(entity).newest(LOG_STEP, from);
        if (mine !== run.current) return;
        setRows((old) =>
          [...(from === null ? [] : (old ?? [])), ...page.items].sort(
            (a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id),
          ),
        );
        setBefore(page.before);
      } catch (e) {
        if (mine === run.current) setError(errorText(e));
      } finally {
        if (mine === run.current) setBusy(false);
      }
    },
    [ds, entity],
  );

  const forget = useCallback(() => void run.current++, []);

  const start = useCallback(() => {
    run.current++;
    setError(null);
    if (allowed) void read(null);
  }, [allowed, read]);

  useEffect(() => {
    start();
    return forget;
  }, [start, forget]);

  return { rows, error, busy, retry: start, older: before === null ? null : () => void read(before) };
}
