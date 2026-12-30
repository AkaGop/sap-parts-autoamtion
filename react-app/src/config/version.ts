/** Which app this is: version, commit and build day (webpack.config.cjs). "dev" in tests. */
const env = (import.meta.env ?? {}) as { VERSION?: string; COMMIT?: string; BUILT?: string };

export const APP_VERSION = env.VERSION
  ? `${env.VERSION} (${[env.COMMIT, env.BUILT].filter(Boolean).join(", ")})`
  : "dev";
