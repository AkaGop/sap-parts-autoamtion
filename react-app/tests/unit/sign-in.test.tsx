// @vitest-environment jsdom
/** M11.1: on SharePoint a failed sign-in stops the app; it never becomes the local user or somebody else. */
import { fireEvent, render, screen } from "@testing-library/react";
import { AppRoot, type Actor } from "../../src/app/AppRoot";
import { useApp } from "../../src/app/AppContext";
import { ALL_PERMISSIONS, SEED_ROLES } from "../../src/domain/permissions";
import { t } from "../../src/i18n/t";
import { loadSignedInUser, SignInError, type SignedInUser } from "../../src/identity/current-user";
import { MemoryListClient } from "../../src/repositories/sharepoint/list-client";
import { createSharePointDataService } from "../../src/services/service-factory";

const getContext = vi.hoisted(() => vi.fn());
vi.mock("@microsoft/power-apps/app", () => ({ getContext }));

const local: SignedInUser = { name: "Local Admin", email: "local@x.invalid", source: "local" };
const never = () => new Promise<never>(() => {});

beforeEach(() => {
  getContext.mockReset();
  sessionStorage.clear();
});

describe("loadSignedInUser", () => {
  it("takes the person of the Microsoft sign-in", async () => {
    getContext.mockResolvedValue({ user: { userPrincipalName: " kelly@x.invalid ", fullName: "Kelly" } });
    const kelly = { name: "Kelly", email: "kelly@x.invalid", source: "power-apps" };
    expect(await loadSignedInUser(null)).toEqual(kelly);
    expect(await loadSignedInUser(local)).toEqual(kelly);
  });

  it.each([
    ["fails", () => Promise.reject(new Error("not in Power Apps"))],
    ["does not answer", never],
    ["has no e-mail", () => Promise.resolve({ user: { fullName: "Kelly" } })],
    ["has no user", () => Promise.resolve({})],
  ])("%s: an error on SharePoint, the local user in local mode", async (_, answer) => {
    getContext.mockImplementation(answer);
    await expect(loadSignedInUser(null, 20)).rejects.toBeInstanceOf(SignInError);
    expect(await loadSignedInUser(local, 20)).toEqual(local);
  });

  it("SharePoint gives a slow sign-in 10 seconds", async () => {
    vi.useFakeTimers();
    try {
      getContext.mockImplementation(never);
      let failed = false;
      const wait = loadSignedInUser(null).catch(() => (failed = true));
      await vi.advanceTimersByTimeAsync(9_000);
      expect(failed).toBe(false);
      await vi.advanceTimersByTimeAsync(1_100);
      await wait;
      expect(failed).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("start on SharePoint", () => {
  const config = { backend: "sharepoint", devUserName: "Dev", devUserEmail: "dev@x.invalid" } as const;
  const kelly: SignedInUser = { name: "Kelly", email: "kelly@x.invalid", source: "power-apps" };
  const Who = () => {
    const { access } = useApp();
    return <p>{`${access.email} ${access.permissions.size}`}</p>;
  };

  async function start(signIn: (l: SignedInUser | null) => Promise<SignedInUser>, admin = "boss@x.invalid") {
    let actor: Actor = { email: "setup@x.invalid", can: () => true };
    const ds = createSharePointDataService(new MemoryListClient(), {
      now: () => new Date(),
      user: () => actor.email,
      can: (p) => actor.can(p),
    });
    await ds.repo("roles").bulkCreate(SEED_ROLES.map((r) => ({ ...r, permissions: [...r.permissions] })));
    await ds.repo("users").bulkCreate([
      { email: admin, name: "Boss", roles: ["Admin"], active: true },
      { email: kelly.email, name: "Kelly", roles: ["Requester"], active: true },
    ]);
    render(
      <AppRoot config={config} ds={ds} setActor={(a) => (actor = a)} signIn={signIn}>
        <Who />
      </AppRoot>,
    );
    return { ds, may: () => ALL_PERMISSIONS.filter((p) => actor.can(p)) };
  }

  it("a failed sign-in blocks with a clear message; Try again starts the app", async () => {
    const signIn = vi.fn().mockRejectedValueOnce(new SignInError()).mockResolvedValue(kelly);
    await start(signIn);
    expect(await screen.findByRole("alert")).toHaveTextContent(t("start.noSignIn"));
    expect(signIn).toHaveBeenCalledWith(null);
    expect(screen.queryByText(/@x\.invalid/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: t("error.retry") }));
    expect(await screen.findByText("kelly@x.invalid 4")).toBeInTheDocument();
  });

  it("a local user is never accepted", async () => {
    await start(async () => local);
    expect(await screen.findByRole("alert")).toHaveTextContent(t("start.noSignIn"));
  });

  it("acting as someone else does not work, and every write uses the rights of the person", async () => {
    sessionStorage.setItem("sap.actAs", "boss@x.invalid");
    const { ds, may } = await start(async () => kelly);
    expect(await screen.findByText("kelly@x.invalid 4")).toBeInTheDocument();
    expect(may()).toHaveLength(4);
    await expect(ds.repo("settings").create({ key: "x", value: 1 })).rejects.toThrow(/do not have the right/);
  });

  it("users or roles cannot be read: the app does not open, Try again is there", async () => {
    const client = new MemoryListClient();
    let broken = true;
    client.hook = () => {
      if (broken) throw new Error("SharePoint is busy");
    };
    const ds = createSharePointDataService(client, { now: () => new Date(), user: () => "" });
    render(
      <AppRoot config={config} ds={ds} setActor={() => {}} signIn={async () => kelly}>
        <Who />
      </AppRoot>,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(/busy/);
    broken = false;
    fireEvent.click(screen.getByRole("button", { name: t("error.retry") }));
    expect(await screen.findByText(/kelly@x\.invalid/)).toBeInTheDocument();
  });
});
