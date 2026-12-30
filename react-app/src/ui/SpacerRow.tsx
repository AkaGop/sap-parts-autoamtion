/** Empty table row that stands in for the rows not drawn by `useVirtualRows` (above or below the view). */
export function SpacerRow({ height, colSpan }: { height: number; colSpan: number }) {
  if (!height) return null;
  return (
    <tr aria-hidden="true" className="spacer-row" style={{ height }}>
      <td colSpan={colSpan} />
    </tr>
  );
}
