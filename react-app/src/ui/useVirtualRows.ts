/** Draw only the rows in view of a scrolling table (fixed row height, measured from the first row). */
import { useEffect, useLayoutEffect, useRef, useState, type DependencyList } from "react";
import { visibleRange } from "./virtual";

export const START_ROW_H = 41;
export const VIEW_H = 560;

/**
 * `enabled` false -> every row (small lists). `resetOn` -> scroll back to the top (new search or sort).
 * Spread `bind` on the scroll container; `win.first..win.last` are the rows to draw, `win.top/bottom` the spacers.
 */
export function useVirtualRows(enabled: boolean, total: number, resetOn: DependencyList) {
  const ref = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [rowH, setRowH] = useState(START_ROW_H);

  // The real row height (fonts, theme, zoom), so the scroll position maps to the right rows.
  useLayoutEffect(() => {
    const h = ref.current?.querySelector<HTMLElement>("tbody tr[data-row]")?.offsetHeight;
    if (h && Math.abs(h - rowH) > 0.5) setRowH(h);
  }, [total, rowH]);

  useEffect(() => {
    ref.current?.scrollTo?.(0, 0);
    setScrollTop(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, resetOn);

  const win = enabled
    ? visibleRange(scrollTop, VIEW_H, rowH, total)
    : { first: 0, last: total, top: 0, bottom: 0 };
  return {
    win,
    bind: {
      ref,
      onScroll: enabled
        ? (e: React.UIEvent<HTMLDivElement>) => setScrollTop(e.currentTarget.scrollTop)
        : undefined,
    },
  };
}
