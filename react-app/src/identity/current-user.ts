/** The person using the app. In Power Apps this comes from the Microsoft sign-in (as in ABF Tracker). */
export interface SignedInUser {
  name: string;
  email: string;
  source: "power-apps" | "local";
}

/** The Microsoft sign-in did not say who is using the app: no name, no rights, no saving. */
export class SignInError extends Error {
  constructor(options?: ErrorOptions) {
    super("The Microsoft sign-in could not be read", options);
    this.name = "SignInError";
  }
}

/** Local mode opened outside Power Apps should start quickly; on SharePoint a slow sign-in gets its time. */
const LOCAL_WAIT_MS = 1_500;
const SIGN_IN_WAIT_MS = 10_000;

/**
 * `local`: the user of local mode, taken when the app does not run inside Power Apps. On SharePoint it is null: then
 * a sign-in that fails or takes too long is an error, never another person.
 */
export async function loadSignedInUser(
  local: SignedInUser | null,
  timeoutMs = local ? LOCAL_WAIT_MS : SIGN_IN_WAIT_MS,
): Promise<SignedInUser> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const { getContext } = await import("@microsoft/power-apps/app");
    const context = await Promise.race([
      getContext(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`no answer in ${timeoutMs} ms`)), timeoutMs);
      }),
    ]);
    const email = context.user?.userPrincipalName?.trim();
    if (email) return { name: context.user.fullName?.trim() || email, email, source: "power-apps" };
    if (!local) throw new Error("no e-mail address in the sign-in");
  } catch (cause) {
    if (!local) throw new SignInError({ cause });
    // Not running inside Power Apps.
  } finally {
    clearTimeout(timer);
  }
  return local;
}
