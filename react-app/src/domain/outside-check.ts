/** What the check for changes outside the app finds (M12.4): users have Edit rights on the SharePoint lists. */
export type OutsideKind =
  /** the stored record was edited: its checksum is wrong */
  | "changed"
  /** a column was edited; the app shows and uses the record, not the column */
  | "column"
  /** the stored record cannot be read any more: the app does not show the row */
  | "damaged"
  /** a row that the app did not write */
  | "added"
  /** two rows for one record */
  | "twice";

export interface OutsideRow {
  entity: string;
  /** the row's name (part description, file name ...), never its id */
  name: string;
  kind: OutsideKind;
  /** the columns that differ */
  columns: string[];
  /** who saved it last in SharePoint, and when */
  by: string;
  at: string;
}

export interface OutsideReport {
  rows: OutsideRow[];
  checked: number;
  /** saved before the app wrote checksums: only their columns are checked */
  withoutChecksum: number;
}
