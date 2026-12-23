import type { FieldIssue } from "../domain/validate-record";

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
    list: string,
  ) {
    super(
      `A row of the SharePoint list ${list} is damaged (its column data_json was changed outside the app). ` +
        "Nothing was saved. Restore the row from its version history in SharePoint, then try again.",
    );
    this.name = "DamagedRecordError";
  }
}
