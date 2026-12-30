/** M15.3 files of quotes and attachments in the library SAP_Documents, on lists and a library in memory. */
import { beforeEach, describe, expect, it } from "vitest";
import { toBase64 } from "../../src/domain/base64";
import type { Permission } from "../../src/domain/permissions";
import { connectedSite } from "../../src/repositories/sharepoint/library-client";
import { LibraryFiles, libraryName } from "../../src/repositories/sharepoint/library-files";
import { MemoryListClient } from "../../src/repositories/sharepoint/list-client";
import { SharePointError } from "../../src/repositories/sharepoint/sharepoint-error";
import { buildBackup, restoreBackup } from "../../src/services/backup-service";
import type { DataService } from "../../src/services/data-service";
import { moveToLibrary, startLibrary, stopLibrary } from "../../src/services/library-service";
import { createLocalDataService, createSharePointDataService } from "../../src/services/service-factory";
import { MemoryDriver } from "../../src/repositories/local/driver";
import { MemoryLibrary } from "../helpers/memory-library";

const SITE = "https://x.invalid/sites/PARTS";
const now = new Date("2026-12-23T16:00:00Z");
const bytesOf = (size: number, seed = 1) =>
  Uint8Array.from({ length: size }, (_, i) => (i * 31 + seed) & 255);
const PDF = toBase64(bytesOf(100_000));

let lists: MemoryListClient;
let lib: MemoryLibrary;
let ds: DataService;
const open = (can: (p: Permission) => boolean = () => true) =>
  createSharePointDataService(
    lists,
    { now: () => now, user: () => "k@x.invalid", can },
    new LibraryFiles(lib, SITE, { clock: () => now.getTime(), waits: [0, 0] }),
  );
const quote = (more: Record<string, unknown> = {}) =>
  ds.repo("quotes").create({ file_name: "Festo F-100.pdf", kind: "pdf", content: PDF, ...more });
const pieces = () => lists.lists.get("SAP_Files")?.size ?? 0;
const names = () => [...lib.files.keys()];

beforeEach(() => {
  lists = new MemoryListClient();
  lib = new MemoryLibrary();
  ds = open();
});

describe("where a file goes", () => {
  it("to the list until the library is switched on, then to its folder under a name people can read", async () => {
    const before = await quote();
    expect(pieces()).toBeGreaterThan(1);
    expect((await startLibrary(ds, now)).every((r) => r.ok)).toBe(true);
    expect(names()).toEqual([]); // the test file is gone
    const n = pieces();
    const q = await quote({ file_name: 'Festo: "F/100".pdf' });
    expect(pieces()).toBe(n);
    expect(names()).toHaveLength(1);
    expect(names()[0]).toMatch(/^\/SAP_Documents\/Quotes\/Festo F 100 2026-12-23 [0-9a-f]{6}\.pdf$/);
    for (const x of [before, q]) expect((await ds.repo("quotes").get(x.id))!.content).toBe(PDF);
    expect(await ds.library!.link("quotes", q.id)).toBe(
      `${SITE}${names()[0]!.split("/").map(encodeURIComponent).join("/")}?web=1`,
    );
    expect(await ds.library!.link("quotes", before.id)).toBeNull();
    await stopLibrary(ds);
    await quote();
    expect(names()).toHaveLength(1);
  });

  it("the text file for SAP stays in the list: the robot reads it there", async () => {
    await startLibrary(ds, now);
    await ds.repo("handovers").create({
      sap_system: "C48",
      part_ids: [],
      file_name: "SAP_request.txt",
      exported_by: "k",
      exported_at: now.toISOString(),
      content: PDF,
    });
    expect(names()).toEqual([]);
    expect(pieces()).toBeGreaterThan(0);
  });

  it("no folder made by SharePoint: right into the library; no library at all: it is said", async () => {
    await startLibrary(ds, now);
    lib.hook = (op, path) => {
      if (op === "create" && path.includes("/Quotes/"))
        throw new SharePointError("CreateFile", 404, "no folder");
    };
    await quote();
    await quote();
    expect(names().every((n) => /^\/SAP_Documents\/Festo/.test(n))).toBe(true);
    lib.hook = () => {
      throw new SharePointError("CreateFile", 403, "Access denied");
    };
    await expect(quote()).rejects.toThrow(/Access denied/);
    expect(await ds.repo("quotes").count()).toBe(2);
  });

  it("tries again when SharePoint is busy", async () => {
    await startLibrary(ds, now);
    let busy = 2;
    lib.hook = () => {
      if (busy-- > 0) throw new SharePointError("CreateFile", 503);
    };
    await quote();
    expect(names()).toHaveLength(1);
    expect(names()[0]).toContain("/Quotes/");
  });

  it("is switched on only when the trial worked, and only with the right", async () => {
    lib.hook = (op) => {
      if (op === "replace") throw new SharePointError("UpdateFile", 403, "Access denied");
    };
    const trial = await startLibrary(ds, now);
    expect(trial.at(-1)).toMatchObject({ step: "replace", ok: false });
    expect(await ds.library!.isOn()).toBe(false);
    await expect(moveToLibrary(ds)).rejects.toThrow(/Switch the library on/);
    const other = open((p) => p !== "settings.edit");
    await expect(startLibrary(other, now)).rejects.toThrow(/right/);
    await expect(moveToLibrary(other)).rejects.toThrow(/right/);
    const local = createLocalDataService(new MemoryDriver(), { now: () => now, user: () => "k" });
    await expect(stopLibrary(local)).rejects.toThrow(/not connected/);
  });
});

describe("a record with its file in the library", () => {
  beforeEach(async () => void (await startLibrary(ds, now)));

  it("saving the record does not write the file again; deleting it deletes the file", async () => {
    const q = await quote();
    const saved = await ds.repo("quotes").update(q.id, { quote_no: "F-1" }, q.version);
    expect(names()).toHaveLength(1);
    const other = toBase64(bytesOf(500, 9));
    const again = await ds.repo("quotes").update(q.id, { content: other }, saved.version);
    expect(names()).toHaveLength(1);
    expect((await ds.repo("quotes").get(q.id))!.content).toBe(other);
    await ds.repo("quotes").remove(q.id, again.version);
    expect(names()).toEqual([]);
  });

  it("deleted or changed in SharePoint: no content, and a later save does not lose the link", async () => {
    const q = await quote();
    const [name] = names();
    const original = lib.files.get(name!)!;
    lib.files.set(name!, bytesOf(10));
    expect((await ds.repo("quotes").get(q.id))!.content).toBeNull();
    lib.files.delete(name!);
    expect((await ds.repo("quotes").get(q.id))!.content).toBeNull();
    await ds.repo("quotes").update(q.id, { quote_no: "F-1" }, q.version);
    lib.files.set(name!, original); // brought back from the recycle bin
    expect((await ds.repo("quotes").get(q.id))!.content).toBe(PDF);
  });

  it("SharePoint does not answer: an error, not an empty file", async () => {
    const q = await quote();
    lib.hook = () => {
      throw new SharePointError("GetFileContent", 503);
    };
    await expect(ds.repo("quotes").get(q.id)).rejects.toThrow(/GetFileContent/);
  });

  it("a save that loses takes its file away again", async () => {
    const q = await quote();
    const two = open();
    lib.hook = async (op) => {
      if (op !== "create") return;
      lib.hook = undefined;
      await two.repo("quotes").update(q.id, { quote_no: "other" }, q.version);
    };
    const mine = ds.repo("quotes").update(q.id, { content: toBase64(bytesOf(700)) }, q.version);
    await expect(mine).rejects.toThrow();
    expect(names()).toHaveLength(1);
    expect((await ds.repo("quotes").get(q.id))!.content).toBe(PDF);
  });

  it("a backup holds the files; start fresh and restore keep library and list in step", async () => {
    const q = await quote();
    const backup = await buildBackup(ds, "k@x.invalid", now);
    await ds.wipe!(["quotes"], false);
    expect(names()).toEqual([]);
    await restoreBackup(ds, backup);
    expect(names()).toHaveLength(1);
    expect((await ds.repo("quotes").get(q.id))!.content).toBe(PDF);
  });
});

describe("moving what is in the list", () => {
  const two = async () => {
    const a = await quote();
    const b = await quote({ file_name: "Omron.pdf", content: toBase64(bytesOf(5_000, 3)) });
    await startLibrary(ds, now);
    return [a, b] as const;
  };

  it("every file, version and content stay, the pieces go", async () => {
    const [a, b] = await two();
    const seen: string[] = [];
    expect(await ds.library!.places()).toEqual({ library: 0, list: 2 });
    expect(await moveToLibrary(ds, (d, n) => seen.push(`${d}/${n}`))).toEqual({ moved: 2, left: [] });
    expect(seen).toEqual(["0/2", "1/2", "2/2"]);
    expect(pieces()).toBe(0);
    expect(await ds.library!.places()).toEqual({ library: 2, list: 0 });
    for (const q of [a, b]) expect(await ds.repo("quotes").get(q.id)).toEqual(q);
    expect((await ds.checkOutside!()).rows).toEqual([]);
    expect(await moveToLibrary(ds)).toEqual({ moved: 0, left: [] });
  });

  it("stopped on the way, it goes on the next time", async () => {
    const [a, b] = await two();
    lib.hook = (op, path) => {
      if (op === "create" && path.includes("Omron")) throw new SharePointError("CreateFile", 500, "down");
    };
    await expect(moveToLibrary(ds)).rejects.toThrow(/down/);
    lib.hook = undefined;
    expect(await moveToLibrary(ds)).toEqual({ moved: 1, left: [] });
    for (const q of [a, b]) expect((await ds.repo("quotes").get(q.id))!.content).toBe(q.content);
  });

  it("damaged on the way, not complete, or saved by somebody meanwhile: it stays in the list", async () => {
    const [a] = await two();
    lib.hook = (op, path) => {
      if (op === "read" && path.includes("Omron")) lib.files.set(path, bytesOf(3));
    };
    expect(await moveToLibrary(ds)).toEqual({ moved: 1, left: ["Omron.pdf"] });
    expect(names()).toHaveLength(1);
    expect((await ds.repo("quotes").get(a.id))!.content).toBe(PDF);

    const files = lists.lists.get("SAP_Files")!;
    const [id] = [...files.keys()];
    lib.hook = undefined;
    files.delete(id!);
    expect(await moveToLibrary(ds)).toEqual({ moved: 0, left: ["Omron.pdf"] });
  });

  it("somebody gives the quote another file while it is moved: theirs wins", async () => {
    const q = await quote();
    const other = open();
    await startLibrary(ds, now);
    const theirs = toBase64(bytesOf(900, 5));
    lib.hook = async (op) => {
      if (op !== "create") return;
      lib.hook = undefined;
      await other.repo("quotes").update(q.id, { content: theirs }, q.version);
    };
    expect(await moveToLibrary(ds)).toEqual({ moved: 0, left: ["Festo F-100.pdf"] });
    expect((await ds.repo("quotes").get(q.id))!.content).toBe(theirs);
    expect(names()).toHaveLength(1);
  });
});

describe("names and address", () => {
  it("keeps the name readable and short", () => {
    const n = (s: string) => libraryName(s, now).replace(/ [0-9a-f]{6}(?=\.|$)/, "");
    expect(n("a#b%c.PDF")).toBe("a b c 2026-12-23.PDF");
    expect(n("")).toBe("File 2026-12-23");
    expect(n("x".repeat(200) + ".xlsx")).toBe(`${"x".repeat(80)} 2026-12-23.xlsx`);
    expect(libraryName("a.pdf", now)).not.toBe(libraryName("a.pdf", now));
  });
  it("the site is the one the lists are connected from", () => {
    expect(connectedSite()).toMatch(/^https:\/\/[^/]+\/sites\/[^/]+$/);
    expect(connectedSite({})).toBeNull();
  });
});
