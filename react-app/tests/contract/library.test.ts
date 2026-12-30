/** M15.3: with files in the library the storage behaves exactly as without it. */
import { LibraryFiles } from "../../src/repositories/sharepoint/library-files";
import { MemoryListClient } from "../../src/repositories/sharepoint/list-client";
import { toItem } from "../../src/repositories/sharepoint/mapping";
import { LIBRARY_KEY } from "../../src/repositories/sharepoint/sharepoint-driver";
import { createSharePointDataService } from "../../src/services/service-factory";
import { MemoryLibrary } from "../helpers/memory-library";
import { runRepositoryContract } from "./repository-contract";

const now = new Date("2026-12-02T10:00:00Z");
runRepositoryContract("sharepoint / memory lists and library", async () => {
  const client = new MemoryListClient();
  await client.create(
    "SAP_Settings",
    toItem("settings", { id: "on", version: 1, key: LIBRARY_KEY, value: true }, {}),
  );
  return createSharePointDataService(
    client,
    { now: () => now, user: () => "tester@example.com" },
    new LibraryFiles(new MemoryLibrary(), "https://x.invalid/sites/PARTS"),
  );
});
