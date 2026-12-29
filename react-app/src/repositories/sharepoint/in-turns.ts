/** How many calls to SharePoint run at the same time. */
export const AT_ONCE = 5;

/**
 * Runs `job` for every item, `n` at a time; the answers in the order of the items. After an error no new item is
 * started and those that run are waited for, so nothing is written in the background any more.
 */
export async function inTurns<T, R>(
  n: number,
  items: readonly T[],
  job: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = [];
  const errors: unknown[] = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length && !errors.length) {
      const i = next++;
      try {
        out[i] = await job(items[i]!);
      } catch (e) {
        errors.push(e);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
  if (errors.length) throw errors[0];
  return out;
}
