import { describe, expect, it } from "vitest";
import { publishProblem } from "../../tools/publish-check";

describe("npm run publish (M12.5)", () => {
  const ok = { VERSION: "1.0.0", COMMIT: "abc1234", BUILT: "2026-12-23", BACKEND: "sharepoint" };
  it("publishes only a committed build with the SharePoint lists", () => {
    expect(publishProblem(ok)).toBe("");
    expect(publishProblem({ ...ok, BACKEND: "local" })).toMatch(/in the browser/);
    expect(publishProblem({ ...ok, COMMIT: "abc1234+" })).toMatch(/not committed/);
  });
});
