import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { AppRoot, type Actor } from "./app/AppRoot";
import { loadAppConfig } from "./config/app-config";
import type { Permission } from "./domain/permissions";
import { MemoryDriver } from "./repositories/local/driver";
import type { DataService } from "./services/data-service";
import { createAppDataService, createLocalDataService } from "./services/service-factory";
import "./styles/abf.css";
import "./styles/app.css";

const config = loadAppConfig();
// Who is saving, and with which rights. Until the sign-in is done nothing can be saved on SharePoint; local mode
// loads its start data first.
let actor: Actor = { email: config.devUserEmail, can: () => config.backend === "local" };
const who = { user: () => actor.email, can: (p: Permission) => actor.can(p) };
// a SharePoint list that is not connected stops the start with a message (not a blank page)
let startError: string | undefined;
let ds: DataService;
try {
  ds = createAppDataService(config, who);
} catch (e) {
  startError = e instanceof Error ? e.message : String(e);
  ds = createLocalDataService(new MemoryDriver(), { now: () => new Date(), ...who });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AppRoot config={config} ds={ds} startError={startError} setActor={(a) => (actor = a)}>
      <App />
    </AppRoot>
  </StrictMode>,
);
