import { render } from "@testing-library/react";
import { App } from "../../src/App";
import { AppRoot, type Actor } from "../../src/app/AppRoot";
import type { ServiceContext } from "../../src/services/data-service";
import type { AppConfig } from "../../src/config/app-config";
import { SEED_ROLES } from "../../src/domain/permissions";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { MemoryListClient } from "../../src/repositories/sharepoint/list-client";
import type { LibraryFiles } from "../../src/repositories/sharepoint/library-files";
import type { SeedFile } from "../../src/seed/seed-format";
import { createLocalDataService, createSharePointDataService } from "../../src/services/service-factory";

export const TEST_CONFIG: AppConfig = {
  backend: "local",
  devUserName: "Local Admin",
  devUserEmail: "local.admin@example.invalid",
};

/** A small seed: roles + the four test users (fast; the real seed is tested in tests/data/seed.test.ts). */
export const SMALL_SEED: SeedFile = {
  format: 1,
  source: "test",
  entities: {
    roles: SEED_ROLES.map((r) => ({ name: r.name, permissions: [...r.permissions] })),
    users: [
      { email: "local.admin@example.invalid", name: "Local Admin", roles: ["Admin"], active: true },
      { email: "requester@example.invalid", name: "Test Requester", roles: ["Requester"], active: true },
    ],
    classes: [{ class_name: "ECL_B_1", keyword: "MOTOR", active: true }],
  },
};

/** `lists`: on SharePoint lists in memory (what exists only there: the SAP robot). */
export function renderApp(
  seed: SeedFile = SMALL_SEED,
  { lists = false, library = null as LibraryFiles | null } = {},
) {
  let actor: Actor = { email: TEST_CONFIG.devUserEmail, can: () => true };
  const ctx: ServiceContext = {
    now: () => new Date("2026-12-02T10:00:00Z"),
    user: () => actor.email,
    can: (p) => actor.can(p),
  };
  const ds = lists
    ? createSharePointDataService(new MemoryListClient(), ctx, library)
    : createLocalDataService(new MemoryDriver(), ctx);
  const view = render(
    <AppRoot
      config={TEST_CONFIG}
      ds={ds}
      setActor={(e) => (actor = e)}
      loadSeed={async () => structuredClone(seed)}
      signIn={async (local) => local!}
    >
      <App />
    </AppRoot>,
  );
  return { ...view, ds, actor: () => actor.email };
}
