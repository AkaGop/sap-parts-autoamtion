import { hrefFor, parseHash, VIEWS } from "../../src/shell/routes";

describe("routes", () => {
  it("empty hash opens the dashboard", () => {
    expect(parseHash("").view.key).toBe("dashboard");
    expect(parseHash("#/").view.key).toBe("dashboard");
  });
  it("every view round-trips through its href", () => {
    for (const v of VIEWS) expect(parseHash(hrefFor(v.key)).view.key).toBe(v.key);
  });
  it("ignores sub paths and query", () => {
    expect(parseHash("#/parts/SP-1?x=1").view.key).toBe("parts");
  });
  it("unknown pages fall back and report the name", () => {
    expect(parseHash("#/nope")).toMatchObject({ view: { key: "dashboard" }, unknown: "nope" });
  });
  it("keys are unique", () => {
    expect(new Set(VIEWS.map((v) => v.key)).size).toBe(VIEWS.length);
  });
});
