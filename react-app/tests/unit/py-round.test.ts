/** pyRound = Python round(): exact binary value, exact halves to even. */
import { describe, expect, it } from "vitest";
import { pyRound } from "../../src/domain/quotes/normalise";

describe("pyRound", () => {
  it.each([
    [11.685, 2, 11.69],
    [2.675, 2, 2.67],
    [0.125, 2, 0.12],
    [0.375, 2, 0.38],
    [0.5, 0, 0],
    [1.5, 0, 2],
    [2.5, 0, 2],
    [-2.5, 0, -2],
    [-11.685, 2, -11.69],
    [96.29, 4, 96.29],
    [0.00305, 4, 0.0031],
    [1234.5678, 0, 1235],
    [264.74, 2, 264.74],
  ])("round(%s, %s) = %s", (x, d, r) => {
    expect(pyRound(x, d)).toBe(r);
  });
});
