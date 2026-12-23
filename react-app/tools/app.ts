/**
 * The app with one storage, chosen on purpose and not by a forgotten .env (M12.5), on Windows, Mac and Linux:
 *
 *   tsx tools/app.ts dev local|sharepoint|training
 *   tsx tools/app.ts build local|sharepoint|training
 *   tsx tools/app.ts publish            builds for SharePoint, checks the build, publishes it to Power Apps
 *   tsx tools/app.ts publish training   the same for the training app (M15.4), an app of its own
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { publishProblem, type BuildInfo } from "./publish-check";

const [, , step, target = "sharepoint"] = process.argv;
const training = target === "training";
const backend = training ? "local" : target;

function npm(...args: string[]) {
  const r = spawnSync("npm", ["run", ...args], {
    stdio: "inherit",
    shell: true, // npm is npm.cmd on Windows
    env: { ...process.env, APP_DATA_BACKEND: backend, APP_TRAINING: String(training) },
  });
  if (r.status) process.exit(r.status);
}

{
  if (!["dev", "build", "publish"].includes(step ?? "") || !["local", "sharepoint"].includes(backend)) {
    console.error("Use: tsx tools/app.ts dev|build|publish local|sharepoint|training");
    process.exit(1);
  }
  if (step !== "publish") npm(step!);
  else {
    npm("build");
    const info = JSON.parse(
      readFileSync(new URL("../dist/build-info.json", import.meta.url), "utf8"),
    ) as BuildInfo;
    const { appDisplayName } = JSON.parse(
      readFileSync(new URL("../power.config.json", import.meta.url), "utf8"),
    ) as { appDisplayName?: string };
    const problem = publishProblem(info, training ? "training" : "real", appDisplayName ?? "");
    if (problem) {
      console.error(`Not published. ${problem}`);
      process.exit(1);
    }
    console.log(
      `Publishing version ${info.VERSION} (${info.COMMIT}, ${info.BUILT}) ${training ? "as the training app" : "with the SharePoint lists"} ...`,
    );
    npm("pa", "--", "app", "push");
  }
}
