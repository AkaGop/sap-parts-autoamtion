import { describe, expect, it } from "vitest";
import { publishProblem } from "../../tools/publish-check";

describe("npm run publish (M12.5, M15.4)", () => {
  const ok = { VERSION: "1.0.0", COMMIT: "abc1234", BUILT: "2026-12-23", BACKEND: "sharepoint" };
  const training = { ...ok, BACKEND: "local", TRAINING: true };
  it("publishes only a committed build with the SharePoint lists", () => {
    expect(publishProblem(ok, "real", "SAP Parts")).toBe("");
    expect(publishProblem({ ...ok, BACKEND: "local" }, "real", "SAP Parts")).toMatch(/in the browser/);
    expect(publishProblem({ ...ok, COMMIT: "abc1234+" }, "real", "SAP Parts")).toMatch(/not committed/);
  });
  it("the training build goes only to the training app, and nothing else goes there", () => {
    expect(publishProblem(training, "training", "SAP Parts - Training")).toBe("");
    expect(publishProblem(training, "training", "SAP Parts")).toMatch(/replace the real app/);
    expect(publishProblem(training, "real", "SAP Parts")).toMatch(/training build/);
    expect(publishProblem(ok, "real", "SAP Parts - Training")).toMatch(/points to the training app/);
    expect(publishProblem(ok, "training", "SAP Parts - Training")).toMatch(/not a training build/);
    expect(publishProblem({ ...training, COMMIT: "a+" }, "training", "SAP Parts - Training")).toMatch(
      /committed/,
    );
  });
});
