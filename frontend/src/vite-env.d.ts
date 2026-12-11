/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The API's origin, e.g. http://localhost:8080, with no trailing slash. */
  readonly VITE_API_URL: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
