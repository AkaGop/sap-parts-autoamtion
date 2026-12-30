// @vitest-environment jsdom
/** M15.3 Settings > Data > Files in SharePoint: switch on after a trial, move, and the link at the file. */
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { toBase64 } from "../../src/domain/base64";
import { t } from "../../src/i18n/t";
import { LibraryFiles } from "../../src/repositories/sharepoint/library-files";
import { SharePointError } from "../../src/repositories/sharepoint/sharepoint-error";
import { MemoryLibrary } from "../helpers/memory-library";
import { renderApp } from "../helpers/render-app";

afterEach(() => void (window.location.hash = ""));

async function open() {
  const lib = new MemoryLibrary();
  window.location.hash = "#/settings/data";
  const { ds } = renderApp(undefined, {
    lists: true,
    library: new LibraryFiles(lib, "https://x.invalid/sites/PARTS", { waits: [] }),
  });
  await screen.findByTestId("library-state");
  const q = await ds.repo("quotes").create({
    file_name: "Festo.xlsx",
    kind: "spare_part_list",
    content: toBase64(new Uint8Array([1, 2, 3])),
  } as never);
  return { lib, ds, q };
}
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("Files in SharePoint", () => {
  it("a trial that fails changes nothing and says why", async () => {
    const { lib, ds } = await open();
    lib.hook = () => {
      throw new SharePointError("CreateFile", 403, "Access denied");
    };
    click(t("library.start"));
    expect(await screen.findByTestId("library-failed")).toHaveTextContent(/Create a file.*Access denied/);
    expect(await ds.library!.isOn()).toBe(false);
  });

  it("on, move, off", async () => {
    const { lib } = await open();
    click(t("library.start"));
    await waitFor(() => expect(screen.getByTestId("library-state")).toHaveTextContent(t("library.on")));
    click(t("library.move", { count: 1 }));
    await waitFor(() =>
      expect(screen.getByTestId("library-state")).toHaveTextContent(
        t("library.places", { count: 1, list: 0 }),
      ),
    );
    expect(lib.files.size).toBe(1);
    click(t("library.stop"));
    await waitFor(() => expect(screen.getByTestId("library-state")).toHaveTextContent(t("library.off")));
  });

  it("the page of a quote links to a PDF in the library, not to one in the list", async () => {
    const { ds } = await open();
    const pdf = (name: string) =>
      ds.repo("quotes").create({ file_name: name, kind: "pdf", content: "AQID" } as never);
    const old = await pdf("Old.pdf");
    click(t("library.start"));
    await waitFor(() => expect(screen.getByTestId("library-state")).toHaveTextContent(t("library.on")));
    const q = await pdf("Festo.pdf");
    window.location.hash = `#/quotes/${q.id}`;
    const link = await screen.findByRole("link", { name: t("library.openFile", { name: "Festo.pdf" }) });
    expect(link).toHaveAttribute("href", await ds.library!.link("quotes", q.id));
    window.location.hash = `#/quotes/${old.id}`;
    await waitFor(() => expect(screen.queryByText(t("library.open"))).toBeNull());
  });
});
