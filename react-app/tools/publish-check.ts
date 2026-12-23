/** What webpack writes into dist/build-info.json. */
export interface BuildInfo {
  VERSION: string;
  COMMIT: string;
  BUILT: string;
  BACKEND: string;
  TRAINING?: boolean;
}

/**
 * Why this build must not be published, or "". `target`: the real app or the training app. `appName`: the app
 * power.config.json points to, so that neither can take the place of the other.
 */
export function publishProblem(info: BuildInfo, target: "real" | "training", appName: string): string {
  if (info.COMMIT.endsWith("+"))
    return "There are changes that are not committed: commit them first, so the version in Help says what runs.";
  const trainingApp = /training/i.test(appName);
  if (target === "training") {
    if (!info.TRAINING || info.BACKEND !== "local") return "This is not a training build.";
    if (!trainingApp)
      return `power.config.json points to "${appName}", not to a training app (docs/GO_LIVE.md, The training app): it would replace the real app.`;
    return "";
  }
  if (info.TRAINING) return "This is a training build.";
  if (info.BACKEND !== "sharepoint")
    return `This build keeps the data in the browser (${info.BACKEND}): every user would have their own empty app.`;
  if (trainingApp) return `power.config.json points to the training app "${appName}".`;
  return "";
}
