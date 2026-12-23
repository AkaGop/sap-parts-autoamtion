/** How many rows are saved or deleted at the same time. More brings little: SharePoint slows down who asks too much. */
export const AT_ONCE = 5;

/**
 * Runs a step for each item, a few at the same time; the answers are in the order of the items. After an error no new
 * item is started, those that run are waited for, then the first error is thrown: nothing goes on in the background.
 */
export async function eachAtOnce<T, R>(
  items: readonly T[],
  step: (item: T) => Promise<R>,
  atOnce = AT_ONCE,
): Promise<R[]> {
  const out: R[] = [];
  const errors: unknown[] = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length && !errors.length) {
      const i = next++;
      try {
        out[i] = await step(items[i]!);
      } catch (e) {
        errors.push(e);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(atOnce, items.length) }, worker));
  if (errors.length) throw errors[0];
  return out;
}
