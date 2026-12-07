/** Starts the app: sign-in, test data (local mode), users and roles; then renders the shell. */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { AppConfig } from "../config/app-config";
import type { Role, User } from "../domain/types";
import { t } from "../i18n/t";
import { resolveAccess } from "../identity/access";
import { loadSignedInUser, type SignedInUser } from "../identity/current-user";
import { ensureSeeded, fetchSeed, resetTestData } from "../seed/load-seed";
import { addSapTestParts } from "../seed/sap-test-parts";
import type { SeedFile } from "../seed/seed-format";
import type { DataService } from "../services/data-service";
import { AppContext, type AppState } from "./AppContext";
import { readStored, writeStored } from "../ui/storage";

const ACT_AS_KEY = "sap.actAs";

const readActAs = () => readStored(ACT_AS_KEY, "session");

export interface AppRootProps {
  config: AppConfig;
  ds: DataService;
  /** The data service asks this for the person saving (audit "by"). */
  setActor: (email: string) => void;
  loadSeed?: () => Promise<SeedFile>;
  signIn?: (local: SignedInUser) => Promise<SignedInUser>;
  /** Set when the data service could not be made (e.g. a SharePoint list not connected): shown instead of the app. */
  startError?: string;
  children: ReactNode;
}

type Phase = { kind: "starting" } | { kind: "error"; message: string } | { kind: "ready" };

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
    startError ? { kind: "error", message: startError } : { kind: "starting" },
  );
  const [signedIn, setSignedIn] = useState<SignedInUser | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [actAsEmail, setActAsEmail] = useState<string | null>(readActAs);
  const started = useRef(false);

  const refreshAccess = useCallback(async () => {
    const [u, r] = await Promise.all([ds.repo("users").all(), ds.repo("roles").all()]);
    setUsers(u);
    setRoles(r);
  }, [ds]);

  useEffect(() => {
    if (started.current || startError) return;
    started.current = true;
    void (async () => {
      try {
        const local: SignedInUser = { name: config.devUserName, email: config.devUserEmail, source: "local" };
        const who = await signIn(local);
        setSignedIn(who);
        setActor(who.email);
        if (config.backend === "local") await ensureSeeded(ds, loadSeed);
        await refreshAccess();
        setPhase({ kind: "ready" });
      } catch (e) {
        setPhase({ kind: "error", message: e instanceof Error ? e.message : String(e) });
      }
    })();
  }, [config, ds, loadSeed, refreshAccess, setActor, signIn, startError]);

  const access = useMemo(
    () => (signedIn ? resolveAccess(signedIn, users, roles, actAsEmail) : null),
    [signedIn, users, roles, actAsEmail],
  );
  useEffect(() => {
    if (access) setActor(access.email);
  }, [access, setActor]);

  const state = useMemo<AppState | null>(() => {
    if (!access || !signedIn) return null;
    return {
      ds,
      access,
      can: (p) => access.permissions.has(p),
      testUsers:
        signedIn.source === "local"
          ? users.filter((u) => u.active).sort((a, b) => a.name.localeCompare(b.name))
          : [],
      actAs: (email) => {
        setActAsEmail(email);
        writeStored(ACT_AS_KEY, email || null, "session");
      },
      refreshAccess,
      resetTestData:
        config.backend === "local"
          ? async () => {
              await resetTestData(ds, loadSeed);
              await refreshAccess();
            }
          : undefined,
      addSapTestParts: config.backend === "local" ? () => addSapTestParts(ds) : undefined,
    };
  }, [access, signedIn, ds, users, refreshAccess, config.backend, loadSeed]);

  if (phase.kind === "error")
    return (
      <div className="gate">
        <div className="gate-card" role="alert">
          <h1>{t("start.failed")}</h1>
          <p className="gate-lead">{phase.message}</p>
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
          <p className="gate-lead">{config.backend === "local" ? t("start.local") : t("start.text")}</p>
        </div>
      </div>
    );
  return <AppContext.Provider value={state}>{children}</AppContext.Provider>;
}
