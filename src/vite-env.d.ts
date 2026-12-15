/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  /** OAuth client ID (Google Cloud, «Web application») for the Drive backup; optional. */
  readonly VITE_GOOGLE_CLIENT_ID?: string
}

/** The version in package.json and when this build was made (vite.config.ts). */
declare const __APP_VERSION__: string
declare const __BUILD_DATE__: string
