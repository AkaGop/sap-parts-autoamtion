import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { AppRoot } from "./app/AppRoot";
import { loadAppConfig } from "./config/app-config";
import { createAppDataService } from "./services/service-factory";
import "./styles/abf.css";
import "./styles/abf-screens.css";
import "./styles/app.css";

const config = loadAppConfig();
let actor = config.devUserEmail;
const ds = createAppDataService(config, () => actor);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AppRoot config={config} ds={ds} setActor={(email) => (actor = email)}>
      <App />
    </AppRoot>
  </StrictMode>,
);
