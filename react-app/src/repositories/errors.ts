import type { FieldIssue } from "../domain/validate-record";
import { SharePointError } from "./sharepoint/sharepoint-error";

/** Someone else saved the record since it was loaded. `current` is the newest version. */
export class ConflictError<T = unknown> extends Error {
  constructor(
    readonly entity: string,
    readonly id: string,
    readonly expectedVersion: number,
    readonly current: T | null,
  ) {
    super(
      current
        ? `${entity} ${id} was changed by someone else (you had version ${expectedVersion}, now ${(current as { version?: number }).version})`
        : `${entity} ${id} was deleted by someone else`,
    );
    this.name = "ConflictError";
  }
}

export class NotFoundError extends Error {
  constructor(
    readonly entity: string,
    readonly id: string,
  ) {
    super(`${entity} ${id} not found`);
    this.name = "NotFoundError";
  }
}

export class ValidationError extends Error {
  constructor(
    readonly entity: string,
    readonly issues: FieldIssue[],
  ) {
    super(`${entity}: ${issues.map((i) => i.message).join("; ")}`);
    this.name = "ValidationError";
  }
}

/** The row is there, but its content cannot be read (edited by hand in SharePoint): never overwritten silently. */
export class DamagedRecordError extends Error {
  constructor(
    readonly entity: string,
    readonly id: string,
    readonly list: string,
  ) {
    super(
      `A row of the SharePoint list ${list} is damaged (its column data_json was changed outside the app). ` +
        "Nothing was saved. Restore the row from its version history in SharePoint, then try again.",
    );
    this.name = "DamagedRecordError";
  }
}

/** An optional list that nobody has made in SharePoint yet. */
export class ListMissingError extends Error {
  constructor(readonly list: string) {
    super(`The SharePoint list ${list} is not made yet (docs/GO_LIVE.md, step 2)`);
    this.name = "ListMissingError";
  }
}

/** Why a step was not done, for a list of reasons ("Pump: ..."): never the raw text of SharePoint. */
export function reasonOf(e: unknown): string {
  if (e instanceof ValidationError) return [...new Set(e.issues.map((i) => i.message))].join(" ");
  if (e instanceof ConflictError) return "someone else saved it in the meantime - open it again";
  if (e instanceof SharePointError) return "SharePoint did not save it - please try again";
  return e instanceof Error ? e.message : String(e);
}
