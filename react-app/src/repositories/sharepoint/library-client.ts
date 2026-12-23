/**
 * Files in a SharePoint document library through the SharePoint connector added as an *action* (M12.9, a trial):
 * `npm run pa -- app add data-source --connector shared_sharepointonline --as action`. The trial worked in the real
 * Power Apps on 2026-12-23. What is kept there: library-files.ts (M15.3).
 */
import { getClient } from "@microsoft/power-apps/data";
import { dataSourcesInfo } from "../../../.power/schemas/appschemas/dataSourcesInfo";
import config from "../../../power.config.json";
import { SharePointError } from "./sharepoint-error";

export interface LibraryClient {
  /** Returns SharePoint's id of the new file. */
  create(folder: string, name: string, content: Uint8Array): Promise<string>;
  read(id: string): Promise<Uint8Array>;
  replace(id: string, content: Uint8Array): Promise<void>;
  remove(id: string): Promise<void>;
}

/** The connected action source of SharePoint (its name is the CLI's choice), or null. */
export function actionSource(info: Record<string, unknown> = dataSourcesInfo): string | null {
  const has = (v: unknown) => {
    const apis = (v as { apis?: Record<string, unknown> } | null)?.apis;
    return !!apis && "CreateFile" in apis && "GetFileContent" in apis;
  };
  return Object.keys(info).find((k) => has(info[k])) ?? null;
}

/** The address of the site the lists are connected from; the library is on the same one. */
export function connectedSite(power: unknown = config): string | null {
  type Refs = Record<string, { dataSets?: Record<string, { dataSources?: Record<string, unknown> }> }>;
  for (const ref of Object.values((power as { connectionReferences?: Refs }).connectionReferences ?? {}))
    for (const [site, set] of Object.entries(ref.dataSets ?? {}))
      if ("sap_files" in (set.dataSources ?? {})) return site;
  return null;
}

const toBase64 = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};

export class PowerAppsLibraryClient implements LibraryClient {
  private readonly client = getClient(dataSourcesInfo as never);
  constructor(
    private readonly source: string,
    /** address of the site, https://... */
    private readonly site: string,
  ) {}

  private async call<T>(operationName: string, parameters: Record<string, unknown>): Promise<T> {
    const r = await this.client.executeAsync<Record<string, unknown>, T>({
      connectorOperation: {
        tableName: this.source,
        operationName,
        parameters: { dataset: this.site, ...parameters },
      },
    });
    if (!r.success) {
      const e = r.error as { message?: string; status?: number } | undefined;
      throw new SharePointError(operationName, e?.status ?? null, e?.message);
    }
    return r.data;
  }

  async create(folder: string, name: string, content: Uint8Array) {
    const meta = await this.call<{ Id?: string }>("CreateFile", {
      folderPath: folder,
      name,
      body: toBase64(content),
      queryParametersSingleEncoded: true,
    });
    if (!meta?.Id) throw new SharePointError("CreateFile", null, "SharePoint gave no id for the new file");
    return meta.Id;
  }

  async read(id: string) {
    const data = await this.call<unknown>("GetFileContent", { id, inferContentType: false });
    if (data instanceof Uint8Array) return data;
    if (data instanceof ArrayBuffer) return new Uint8Array(data);
    throw new SharePointError("GetFileContent", null, `the content came as ${typeof data}, not as bytes`);
  }

  async replace(id: string, content: Uint8Array) {
    await this.call("UpdateFile", { id, body: toBase64(content) });
  }

  async remove(id: string) {
    await this.call("DeleteFile", { id });
  }
}
