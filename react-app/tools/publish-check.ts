/** What webpack writes into dist/build-info.json. */
export interface BuildInfo {
  VERSION: string;
  COMMIT: string;
  BUILT: string;
  BACKEND: string;
}

/** Why this build must not be published, or "". */
export function publishProblem(info: BuildInfo): string {
  if (info.BACKEND !== "sharepoint")
    return `This build keeps the data in the browser (${info.BACKEND}): every user would have their own empty app.`;
  if (info.COMMIT.endsWith("+"))
    return "There are changes that are not committed: commit them first, so the version in Help says what runs.";
  return "";
}
