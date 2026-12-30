/**
 * The SAP robot without a cloud flow (decision 126): the folder Robot of the library SAP_Documents is synced to one PC
 * with OneDrive. The app puts the text file of a run there. Power Automate Desktop looks into the folder, takes the file
 * out (so a file that is gone = the robot works on it), runs the script in a folder of its own and puts the results
 * file, or a text that says what went wrong, back when the script is done.
 */
import { fromBase64 } from "../domain/base64";
import type { LibraryClient, LibraryFile } from "../repositories/sharepoint/library-client";
import { LIBRARY, notThere } from "../repositories/sharepoint/library-files";

export const ROBOT_FOLDER = `/${LIBRARY}/Robot`;

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
export const fileNamed = (files: readonly LibraryFile[], name: string) =>
  files.find((f) => same(f.name, name));

export const robotFiles = (lib: LibraryClient) => lib.list(ROBOT_FOLDER);

/** false = it was not there any more. */
export async function removeFile(lib: LibraryClient, f: LibraryFile): Promise<boolean> {
  try {
    await lib.remove(f.id);
    return true;
  } catch (e) {
    if (notThere(e)) return false;
    throw e;
  }
}

/** `content`: base64, as the run keeps it. */
export async function putRequest(lib: LibraryClient, name: string, content: string): Promise<LibraryFile> {
  return { id: await lib.create(ROBOT_FOLDER, name, fromBase64(content)), name };
}

export async function readText(lib: LibraryClient, f: LibraryFile): Promise<string> {
  // TextDecoder takes the byte order mark out
  return new TextDecoder().decode(await lib.read(f.id));
}
