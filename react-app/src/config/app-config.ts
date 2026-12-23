/** Environment values from .env (APP_* keys), read once at start. */
export type Backend = "local" | "sharepoint";

export interface AppConfig {
  backend: Backend;
  /** the training app: data in this browser, nothing for SAP (M15.4) */
  training?: boolean;
  devUserName: string;
  devUserEmail: string;
}

export function loadAppConfig(env: Record<string, string | undefined> = import.meta.env): AppConfig {
  const raw = (env.APP_DATA_BACKEND ?? "local").trim().toLowerCase();
  if (raw !== "local" && raw !== "sharepoint")
    throw new Error(`APP_DATA_BACKEND must be local or sharepoint (is "${raw}")`);
  const training = env.APP_TRAINING?.trim().toLowerCase() === "true";
  if (training && raw !== "local") throw new Error("APP_TRAINING needs APP_DATA_BACKEND=local");
  return {
    backend: raw,
    training,
    devUserName: env.APP_DEV_USER_NAME?.trim() || "Local Admin",
    devUserEmail: env.APP_DEV_USER_EMAIL?.trim() || "local.admin@example.invalid",
  };
}
