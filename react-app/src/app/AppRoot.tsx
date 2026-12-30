/** Starts the app: sign-in, start data (local mode), users and roles; then renders the shell. */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { AppConfig } from "../config/app-config";
import type { Permission } from "../domain/permissions";
import type { Role, User } from "../domain/types";
import { t } from "../i18n/t";
import { resolveAccess } from "../identity/access";
import { loadSignedInUser, SignInError, type SignedInUser } from "../identity/current-user";
import { ensureSeeded, fetchSeed } from "../seed/load-seed";
import type { SeedFile } from "../seed/seed-format";
import type { DataService } from "../services/data-service";
import { AppContext, type AppState } from "./AppContext";
import { APP_VERSION } from "../config/version";
import { SCRIPT_VERSION } from "../domain/sap-request";
import { errorText, keepErrorsWith, noteError } from "../ui/errors";
import { readStored } from "../ui/storage";

/** Local mode: the automatic tests start as a user with fewer rights by writing the email here. */
const ACT_AS_KEY = "sap.actAs";

/** Who is saving: the "by" of every change, and what they may do. */
export interface Actor {
  email: string;
  can: (p: Permission) => boolean;
}

export interface AppRootProps {
  config: AppConfig;
  ds: DataService;
  /** The data service asks this for the person saving (audit "by") and checks every write with their rights. */
  setActor: (actor: Actor) => void;
  loadSeed?: () => Promise<SeedFile>;
  /** `local` is null on SharePoint: nobody else is taken when the sign-in fails. */
  signIn?: (local: SignedInUser | null) => Promise<SignedInUser>;
  /** Set when the data service could not be made (e.g. a SharePoint list not connected): shown instead of the app. */
  startError?: string;
  children: ReactNode;
}

/** "parts/SP-2026-00042" -> "parts": the page, without what was open on it. */
const pageName = (hash: string) => hash.replace(/^#\/?/, "").split("/")[0] || "dashboard";

const detailOf = (e: unknown) =>
  (e instanceof Error ? `${e.name}: ${e.message}\n${e.stack ?? ""}` : String(e)).slice(0, 4000);

type Phase = { kind: "starting" } | { kind: "error"; message: string; retry: boolean } | { kind: "ready" };

export function AppRoot({
  config,
  ds,
  setActor,
  loadSeed = fetchSeed,
  signIn = loadSignedInUser,
  startError,
  children,
}: AppRootProps) {
  const [phase, setPhase] = useState<Phase>(
    startError ? { kind: "error", message: startError, retry: false } : { kind: "starting" },
  );
  const [signedIn, setSignedIn] = useState<SignedInUser | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [actAsEmail] = useState(() => readStored(ACT_AS_KEY, "session"));
  const started = useRef(false);
  const isLocal = config.backend === "local";

  // every error a person sees, and every one that nobody caught, goes to the error log
  const email = useRef("");
  useEffect(() => {
    keepErrorsWith((e, message) => {
      void ds.keepError({
        at: new Date().toISOString(),
        by: email.current || "not signed in",
        app_version: APP_VERSION,
        script_version: SCRIPT_VERSION,
        page: pageName(window.location.hash),
        message: message.slice(0, 255),
        detail: detailOf(e),
      });
    });
    const failed = (e: ErrorEvent) => noteError(e.error ?? e.message);
    const rejected = (e: PromiseRejectionEvent) => noteError(e.reason);
    window.addEventListener("error", failed);
    window.addEventListener("unhandledrejection", rejected);
    return () => {
      keepErrorsWith(() => {});
      window.removeEventListener("error", failed);
      window.removeEventListener("unhandledrejection", rejected);
    };
  }, [ds]);

  const refreshAccess = useCallback(async () => {
    const [u, r] = await Promise.all([ds.repo("users").all(), ds.repo("roles").all()]);
    setUsers(u);
    setRoles(r);
  }, [ds]);

  const start = useCallback(async () => {
    setPhase({ kind: "starting" });
    try {
      const local: SignedInUser = { name: config.devUserName, email: config.devUserEmail, source: "local" };
      // training: everybody is the admin of their own data, whoever signed in
      const who = config.training ? local : await signIn(isLocal ? local : null);
      if (!isLocal && who.source !== "power-apps") throw new SignInError();
      setSignedIn(who);
      email.current = who.email;
      // no rights yet: only local mode writes its start data now
      setActor({ email: who.email, can: () => isLocal });
      if (isLocal) await ensureSeeded(ds, loadSeed);
      await refreshAccess();
      setPhase({ kind: "ready" });
    } catch (e) {
      const message = e instanceof SignInError ? t("start.noSignIn") : errorText(e);
      setPhase({ kind: "error", message, retry: true });
    }
  }, [config, ds, isLocal, loadSeed, refreshAccess, setActor, signIn]);

  useEffect(() => {
    if (started.current || startError) return;
    started.current = true;
    void start();
  }, [start, startError]);

  const access = useMemo(
    // acting as someone else exists only for the tests in local mode
    () => (signedIn ? resolveAccess(signedIn, users, roles, isLocal ? actAsEmail : null) : null),
    [signedIn, users, roles, isLocal, actAsEmail],
  );
  useEffect(() => {
    if (access && phase.kind === "ready")
      setActor({ email: access.email, can: (p) => access.permissions.has(p) });
  }, [access, phase.kind, setActor]);

  const state = useMemo<AppState | null>(() => {
    if (!access || !signedIn) return null;
    return {
      ds,
      access,
      can: (p) => access.permissions.has(p),
      refreshAccess,
    };
  }, [access, signedIn, ds, refreshAccess]);

  if (phase.kind === "error")
    return (
      <div className="gate">
        <div className="gate-card" role="alert">
          <h1>{t("start.failed")}</h1>
          <p className="gate-lead">{phase.message}</p>
          {phase.retry ? (
            <button type="button" className="btn-primary" onClick={() => void start()}>
              {t("error.retry")}
            </button>
          ) : null}
        </div>
      </div>
    );
  if (phase.kind === "starting" || !state)
    return (
      <div className="gate">
        <div className="gate-card" role="status" aria-live="polite">
          <div className="gate-brand">
            <strong>{t("app.name")}</strong>
          </div>
          <h1>{t("start.title")}</h1>
          <p className="gate-lead">{isLocal ? t("start.local") : t("start.text")}</p>
        </div>
      </div>
    );
  return <AppContext.Provider value={state}>{children}</AppContext.Provider>;
}
