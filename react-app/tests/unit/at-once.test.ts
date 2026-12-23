/** Several rows at the same time: order of the answers, never too many, and what happens after an error. */
import { describe, expect, it } from "vitest";
import { MemoryListClient } from "../../src/repositories/sharepoint/list-client";
import { SharePointDriver } from "../../src/repositories/sharepoint/sharepoint-driver";
import { eachAtOnce } from "../../src/services/at-once";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("eachAtOnce", () => {
  it("keeps the order and the limit", async () => {
    let running = 0;
    let most = 0;
    const out = await eachAtOnce(
      [5, 1, 4, 2, 3],
      async (n) => {
        most = Math.max(most, ++running);
        await wait(n);
        running--;
        return n * 10;
      },
      2,
    );
    expect(out).toEqual([50, 10, 40, 20, 30]);
    expect(most).toBe(2);
    expect(await eachAtOnce([], async () => 1)).toEqual([]);
  });

  it("after an error nothing new starts, and what runs is finished before the error is thrown", async () => {
    const done: number[] = [];
    const run = eachAtOnce(
      [1, 2, 3, 4],
      async (n) => {
        if (n === 1) throw new Error("one");
        await wait(5);
        done.push(n);
      },
      2,
    );
    await expect(run).rejects.toThrow("one");
    expect(done).toEqual([2]);
    await wait(10);
    expect(done).toEqual([2]);
  });
});

it("numbers asked for at the same time are all different and without gaps", async () => {
  const d = new SharePointDriver(new MemoryListClient());
  const got = await Promise.all(Array.from({ length: 8 }, () => d.nextCounter("SP-2026")));
  expect(got).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
});

it("a number that could not be taken does not stop the next one", async () => {
  const client = new MemoryListClient();
  const d = new SharePointDriver(client);
  let fail = true;
  client.hook = () => {
    if (fail) throw new Error("offline");
  };
  const first = d.nextCounter("SP-2026");
  await expect(first).rejects.toThrow("offline");
  fail = false;
  expect(await d.nextCounter("SP-2026")).toBe(1);
});
