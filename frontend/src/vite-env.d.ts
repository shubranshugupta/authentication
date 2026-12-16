/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The API's origin, e.g. http://localhost:8080, with no trailing slash. */
  readonly VITE_API_URL: string
}

/**
 * Set by /config.js before the app loads. The Docker image writes it from API_URL, APP_NAME
 * and LOGO_URL (see src/lib/config.ts).
 */
interface Window {
  AUTHCORE_CONFIG?: { apiUrl?: string; appName?: string; logoUrl?: string }
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
