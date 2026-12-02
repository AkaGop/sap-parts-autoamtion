// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { ErrorBoundary } from "../../src/components/ErrorBoundary";
import { t } from "../../src/i18n/t";

function Boom(): never {
  throw new Error("kaputt");
}

describe("ErrorBoundary", () => {
  it("shows the error instead of crashing, and recovers on a new page", () => {
    // React and jsdom report the thrown error on purpose; keep the test output clean.
    vi.spyOn(console, "error").mockImplementation(() => {});
    const swallow = (e: ErrorEvent) => e.preventDefault();
    window.addEventListener("error", swallow);
    const { rerender } = render(
      <ErrorBoundary resetKey="a">
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("kaputt");
    expect(screen.getByText(t("error.title"))).toBeInTheDocument();
    rerender(
      <ErrorBoundary resetKey="b">
        <p>ok</p>
      </ErrorBoundary>,
    );
    expect(screen.getByText("ok")).toBeInTheDocument();
    window.removeEventListener("error", swallow);
  });
});
