// Values come from .env files and are injected at build time by webpack.config.cjs (APP_* keys only).
interface ImportMetaEnv {
  readonly MODE: string;
  readonly [key: string]: string | undefined;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
