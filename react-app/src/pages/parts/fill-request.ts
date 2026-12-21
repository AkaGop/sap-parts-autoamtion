/** "Fill in these lines" from the page of a quote: Parts takes it once and opens the table. */
export interface FillRequest {
  quoteId: string;
  lineIds: ReadonlySet<string>;
}
let waiting: FillRequest | null = null;

export const askToFill = (r: FillRequest) => {
  waiting = r;
};
export const takeFillRequest = (): FillRequest | null => {
  const r = waiting;
  waiting = null;
  return r;
};
