/** M7.2: the SharePoint backend passes the same repository contract as local mode (in-memory lists). */
import { MemoryListClient } from "../../src/repositories/sharepoint/list-client";
import { createSharePointDataService } from "../../src/services/service-factory";
import { runRepositoryContract } from "./repository-contract";

const ctx = { now: () => new Date("2026-12-02T10:00:00Z"), user: () => "tester@example.com" };

runRepositoryContract("sharepoint / memory lists", async () =>
  createSharePointDataService(new MemoryListClient(), ctx),
);
