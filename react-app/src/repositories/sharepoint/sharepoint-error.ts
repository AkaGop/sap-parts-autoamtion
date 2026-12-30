/** A call SharePoint answered with an error, or did not answer. `transient` = trying again may help. */
export class SharePointError extends Error {
  readonly transient: boolean;
  constructor(
    what: string,
    readonly status: number | null,
    detail?: string,
  ) {
    super(`SharePoint ${what} failed${detail ? `: ${detail}` : ""}`);
    this.name = "SharePointError";
    this.transient =
      status === null
        ? /network|timed? ?out|failed to fetch|throttl|too many requests|temporar|unavailable|gateway/i.test(
            detail ?? "",
          )
        : status === 408 || status === 429 || status >= 500;
  }
}
