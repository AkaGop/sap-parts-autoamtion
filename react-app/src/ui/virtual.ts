/** Window of rows to draw for a scroll position (fixed row height). Pure, so it is unit tested. */
export function visibleRange(
  scrollTop: number,
  viewport: number,
  rowHeight: number,
  total: number,
  overscan = 8,
) {
  const first = Math.min(total, Math.max(0, Math.floor(scrollTop / rowHeight) - overscan));
  const last = Math.min(total, Math.ceil((scrollTop + viewport) / rowHeight) + overscan);
  return { first, last, top: first * rowHeight, bottom: (total - last) * rowHeight };
}
