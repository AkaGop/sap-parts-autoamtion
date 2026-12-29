import { describe, expect, it } from "vitest";
import { actionSource, type LibraryClient } from "../../src/repositories/sharepoint/library-client";
import { tryLibrary } from "../../src/services/library-trial";

const now = new Date("2026-12-23T11:00:00Z");
function memory(patch: Partial<LibraryClient> = {}) {
  const files = new Map<string, Uint8Array>();
  const lib: LibraryClient = {
    list: async () => [],
    create: async (folder, name, content) => (files.set(`${folder}/${name}`, content), `${folder}/${name}`),
    read: async (id) => files.get(id) ?? Promise.reject(new Error("404")),
    replace: async (id, content) => void files.set(id, content),
    remove: async (id) => void files.delete(id),
    ...patch,
  };
  return { lib, files };
}

describe("trial of the document library (M12.9)", () => {
  it("goes through all steps and leaves nothing behind", async () => {
    const { lib, files } = memory();
    const r = await tryLibrary(lib, "/SAP_Documents", now);
    expect(r.map((x) => [x.step, x.ok])).toEqual(
      ["create", "read", "replace", "readAgain", "remove", "gone"].map((s) => [s, true]),
    );
    expect(files.size).toBe(0);
  });

  it("notices content that was damaged on the way, and stops there", async () => {
    const { lib } = memory({ read: async () => new TextEncoder().encode("text") });
    const r = await tryLibrary(lib, "/x", now);
    expect(r.at(-1)).toMatchObject({ step: "read", ok: false });
    expect(r).toHaveLength(2);
  });

  it("finds the connected SharePoint actions by what they can do", () => {
    expect(actionSource({ sap_parts: { apis: { Getkind: {} } } })).toBeNull();
    expect(actionSource({ sap: {}, spo: { apis: { CreateFile: {}, GetFileContent: {} } } })).toBe("spo");
    expect(actionSource()).toBe("sharepointonline"); // connected by the user on 2026-12-23 // not connected yet in this project
  });
});
