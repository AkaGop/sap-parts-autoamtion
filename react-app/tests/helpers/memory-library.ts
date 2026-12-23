/** A SharePoint library in memory, with the errors the tests ask for. */
import type { LibraryClient } from "../../src/repositories/sharepoint/library-client";
import { SharePointError } from "../../src/repositories/sharepoint/sharepoint-error";

export class MemoryLibrary implements LibraryClient {
  readonly files = new Map<string, Uint8Array>();
  /** called before every operation: throw to let it fail */
  hook?: (op: "create" | "read" | "replace" | "remove", path: string) => void | Promise<void>;
  private get404(id: string): Uint8Array {
    const f = this.files.get(id);
    if (!f) throw new SharePointError("GetFileContent", 404, "not found");
    return f;
  }
  async create(folder: string, name: string, content: Uint8Array) {
    const id = `${folder}/${name}`;
    await this.hook?.("create", id);
    this.files.set(id, content.slice());
    return id;
  }
  async read(id: string) {
    await this.hook?.("read", id);
    return this.get404(id).slice();
  }
  async replace(id: string, content: Uint8Array) {
    await this.hook?.("replace", id);
    this.get404(id);
    this.files.set(id, content.slice());
  }
  async remove(id: string) {
    await this.hook?.("remove", id);
    this.get404(id);
    this.files.delete(id);
  }
}
