/**
 * Quotes and attachments as real files in the SharePoint library SAP_Documents (M15.3). The record keeps a marker with
 * SharePoint's id of the file and its checksum. The text files for SAP stay in SAP_Files: the cloud flow of the SAP
 * robot reads them there, and nobody can change them by opening them in SharePoint.
 *
 * A new file is written completely before the record points to it, the old one is deleted afterwards: a stop on the
 * way leaves at most a file nobody needs, never a record that points to nothing.
 */
import { fromBase64, toBase64 } from "../../domain/base64";
import type { LibraryClient } from "./library-client";
import { hashText, type LibraryMarker } from "./mapping";
import { SharePointError } from "./sharepoint-error";

export const LIBRARY = "SAP_Documents";
/** Folder of each list whose files go to the library. */
const FOLDERS: Record<string, string> = { quotes: "Quotes", attachments: "Attachments" };

export const goesToLibrary = (table: string) => table in FOLDERS;

/** The file (or folder) does not exist, or not any more. */
export const notThere = (e: unknown) =>
  e instanceof SharePointError && (e.status === 404 || /not found|does not exist/i.test(e.message));

/** "Festo F-100.pdf" -> "Festo F-100 2026-12-23 3f9a1c.pdf": signs SharePoint refuses go, two files never collide. */
export function libraryName(fileName: string, now: Date): string {
  const clean = fileName
    .replace(/[~"#%&*:<>?/\\{|}\p{Cc}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  const dot = clean.lastIndexOf(".");
  const ext = dot > 0 && clean.length - dot <= 6 ? clean.slice(dot) : "";
  const stem = (ext ? clean.slice(0, dot) : clean).slice(0, 80).replace(/^[. ]+|[. ]+$/g, "") || "File";
  return `${stem} ${now.toISOString().slice(0, 10)} ${crypto.randomUUID().slice(0, 6)}${ext}`;
}

export interface LibraryFilesOptions {
  clock?: () => number;
  /** waits before the 2nd, 3rd ... try (ms) */
  waits?: number[];
}

export class LibraryFiles {
  private readonly clock: () => number;
  private readonly waits: number[];
  /** folders SharePoint did not make by itself: their files go right into the library */
  private readonly noFolder = new Set<string>();

  constructor(
    readonly client: LibraryClient,
    /** address of the site, https://... */
    private readonly site: string,
    { clock = () => Date.now(), waits = [500, 1_500, 4_000, 10_000] }: LibraryFilesOptions = {},
  ) {
    this.clock = clock;
    this.waits = waits;
  }

  private async again<T>(run: () => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++)
      try {
        return await run();
      } catch (e) {
        const wait = this.waits[attempt];
        if (!(e instanceof SharePointError && e.transient) || wait === undefined) throw e;
        await new Promise((r) => setTimeout(r, wait));
      }
  }

  /** null = not base64 as the app writes it: it stays in SAP_Files. */
  async save(table: string, fileName: string, content: string): Promise<LibraryMarker | null> {
    let bytes: Uint8Array;
    try {
      bytes = fromBase64(content);
      if (toBase64(bytes) !== content) return null;
    } catch {
      return null;
    }
    const put = (folder: string) =>
      this.again(async () => {
        // a new name for every try: the one before may have arrived after all
        const name = libraryName(fileName, new Date(this.clock()));
        return { lib: await this.client.create(folder, name, bytes), path: `${folder}/${name}` };
      });
    const sub = FOLDERS[table]!;
    let made: { lib: string; path: string };
    if (this.noFolder.has(sub)) made = await put(`/${LIBRARY}`);
    else
      try {
        made = await put(`/${LIBRARY}/${sub}`);
      } catch (e) {
        if (!(e instanceof SharePointError) || e.transient) throw e;
        made = await put(`/${LIBRARY}`);
        this.noFolder.add(sub);
      }
    return { ...made, length: content.length, hash: hashText(content) };
  }

  /** The content, or null when the file was deleted or changed in SharePoint. */
  async read(m: LibraryMarker): Promise<string | null> {
    try {
      const text = toBase64(await this.again(() => this.client.read(m.lib)));
      return text.length === m.length && hashText(text) === m.hash ? text : null;
    } catch (e) {
      if (notThere(e)) return null;
      throw e;
    }
  }

  async remove(m: Pick<LibraryMarker, "lib">): Promise<void> {
    try {
      await this.again(() => this.client.remove(m.lib));
    } catch (e) {
      if (!notThere(e)) throw e;
    }
  }

  /** Opens the file in the browser instead of downloading it. */
  link(m: LibraryMarker): string {
    return `${this.site.replace(/\/+$/, "")}${m.path.split("/").map(encodeURIComponent).join("/")}?web=1`;
  }
}
