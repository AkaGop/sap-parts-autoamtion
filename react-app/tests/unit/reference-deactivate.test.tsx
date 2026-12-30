// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { t } from "../../src/i18n/t";
import { renderApp, SMALL_SEED } from "../helpers/render-app";

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});

const seed = {
  ...SMALL_SEED,
  entities: {
    ...SMALL_SEED.entities,
    classes: [
      { class_name: "ECL_B_00000001", keyword: "USED", active: true },
      { class_name: "ECL_B_00000002", keyword: "FREE", active: true },
    ],
    parts: [
      {
        status: "to_fill",
        plant: "0230",
        sap_system: "C48",
        de_state: "empty",
        class_name: "ECL_B_00000001",
      },
    ],
  },
};

describe("delete vs. deactivate in the reference table", () => {
  it("a class used by a part is deactivated instead of deleted; an unused one is deleted", async () => {
    window.location.hash = "#/reference/classes";
    const { ds, container } = renderApp(seed as never);
    await screen.findByText("2 of 2", {}, { timeout: 10_000 });

    fireEvent.click(screen.getByRole("button", { name: "Delete ECL_B_00000001" }));
    const dlg = await screen.findByRole("dialog", { hidden: true });
    expect(dlg).toHaveTextContent("is used by 1 part(s)");
    fireEvent.click(within(dlg).getByRole("button", { name: t("ref.deactivate"), hidden: true }));
    await screen.findByText("“ECL_B_00000001” deactivated");
    const used = (await ds.repo("classes").all({ class_name: "ECL_B_00000001" }))[0]!;
    expect(used.active).toBe(false);
    await waitFor(() =>
      expect(container.querySelector('tr[data-row="ECL_B_00000001"]')).toHaveTextContent(
        t("common.inactive"),
      ),
    );

    // already inactive: the dialog only explains, there is nothing to submit
    fireEvent.click(screen.getByRole("button", { name: "Delete ECL_B_00000001" }));
    const again = await screen.findByRole("dialog", { hidden: true });
    expect(again).toHaveTextContent(t("ref.alreadyInactive"));
    expect(within(again).queryByRole("button", { name: t("ref.deactivate"), hidden: true })).toBeNull();
    // an informing dialog has one Close button and nothing to cancel
    expect(within(again).queryByRole("button", { name: t("common.cancel"), hidden: true })).toBeNull();
    fireEvent.click(
      within(again)
        .getAllByRole("button", { name: t("common.close"), hidden: true })
        .at(-1)!,
    );

    fireEvent.click(screen.getByRole("button", { name: "Delete ECL_B_00000002" }));
    const del = await screen.findByRole("dialog", { hidden: true });
    fireEvent.click(within(del).getByRole("button", { name: t("common.delete"), hidden: true }));
    await screen.findByText("1 of 1");
    expect(await ds.repo("classes").count()).toBe(1);
  }, 30_000);
});
