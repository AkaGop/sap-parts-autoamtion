// @vitest-environment jsdom
import { act, fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DropZone } from "../../src/ui/DropZone";

const file = (name: string) => new File(["x"], name, { type: "application/pdf" });

describe("DropZone", () => {
  it("files chosen while the previous ones are still being read wait and are read afterwards, in order", async () => {
    const seen: string[] = [];
    let release: () => void = () => undefined;
    const onFiles = (files: File[]) => {
      seen.push(files.map((f) => f.name).join(","));
      return seen.length === 1 ? new Promise<void>((r) => (release = r)) : Promise.resolve();
    };
    const { container } = render(
      <DropZone
        id="f"
        testId="d"
        title="Drop"
        hint=""
        chooseLabel="Choose"
        accept=".pdf"
        multiple
        onFiles={onFiles}
      />,
    );
    const input = container.querySelector("input")!;
    fireEvent.change(input, { target: { files: [file("a.pdf")] } });
    fireEvent.change(input, { target: { files: [file("b.pdf"), file("c.pdf")] } });
    expect(seen).toEqual(["a.pdf"]);
    await act(async () => release());
    expect(seen).toEqual(["a.pdf", "b.pdf,c.pdf"]);
  });

  it("takes only the first file when multiple is off", async () => {
    const seen: string[] = [];
    const { container } = render(
      <DropZone
        id="f"
        testId="d"
        title="Drop"
        hint=""
        chooseLabel="Choose"
        accept=".xlsx"
        onFiles={(fs) => void seen.push(fs.map((f) => f.name).join(","))}
      />,
    );
    await act(async () => {
      fireEvent.drop(container.querySelector("[data-testid=d]")!, {
        dataTransfer: { files: [file("1.xlsx"), file("2.xlsx")] },
      });
    });
    expect(seen).toEqual(["1.xlsx"]);
  });
});
