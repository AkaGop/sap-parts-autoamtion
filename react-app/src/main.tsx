import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { AppRoot } from "./app/AppRoot";
import { loadAppConfig } from "./config/app-config";
import { MemoryDriver } from "./repositories/local/driver";
import type { DataService } from "./services/data-service";
import { createAppDataService, createLocalDataService } from "./services/service-factory";
import "./styles/abf.css";
import "./styles/abf-screens.css";
import "./styles/app.css";

const config = loadAppConfig();
let actor = config.devUserEmail;
// a SharePoint list that is not connected stops the start with a message (not a blank page)
let startError: string | undefined;
let ds: DataService;
try {
  ds = createAppDataService(config, () => actor);
} catch (e) {
  startError = e instanceof Error ? e.message : String(e);
  ds = createLocalDataService(new MemoryDriver(), { now: () => new Date(), user: () => actor });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AppRoot config={config} ds={ds} startError={startError} setActor={(email) => (actor = email)}>
      <App />
    </AppRoot>
  </StrictMode>,
);
