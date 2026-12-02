// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { App } from "../../src/App";

describe("App", () => {
  it("shows the title and both technical checks", () => {
    render(<App />);
    expect(screen.getByRole("heading", { level: 1, name: "SAP Parts Automation" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /read a supplier PDF/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download test Excel" })).toBeInTheDocument();
  });
});
