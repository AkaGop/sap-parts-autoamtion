/** The person using the app. In Power Apps this comes from the Microsoft sign-in (as in ABF Tracker). */
export interface SignedInUser {
  name: string;
  email: string;
  source: "power-apps" | "local";
}

export async function loadSignedInUser(local: SignedInUser, timeoutMs = 1500): Promise<SignedInUser> {
  try {
    const { getContext } = await import("@microsoft/power-apps/app");
    const context = await Promise.race([
      getContext(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), timeoutMs)),
    ]);
    const email = context.user?.userPrincipalName?.trim();
    if (email) return { name: context.user.fullName?.trim() || email, email, source: "power-apps" };
  } catch {
    // Not running inside Power Apps.
  }
  return local;
}
