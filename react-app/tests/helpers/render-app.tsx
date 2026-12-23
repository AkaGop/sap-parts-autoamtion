import { render } from "@testing-library/react";
import { App } from "../../src/App";
import { AppRoot, type Actor } from "../../src/app/AppRoot";
import type { AppConfig } from "../../src/config/app-config";
import { SEED_ROLES } from "../../src/domain/permissions";
import { MemoryDriver } from "../../src/repositories/local/driver";
import type { SeedFile } from "../../src/seed/seed-format";
import { createLocalDataService } from "../../src/services/service-factory";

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

export function renderApp(seed: SeedFile = SMALL_SEED) {
  let actor: Actor = { email: TEST_CONFIG.devUserEmail, can: () => true };
  const ds = createLocalDataService(new MemoryDriver(), {
    now: () => new Date("2026-12-02T10:00:00Z"),
    user: () => actor.email,
    can: (p) => actor.can(p),
  });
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
