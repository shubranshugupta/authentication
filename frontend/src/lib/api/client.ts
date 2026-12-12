import { ApiError } from './errors'
import type { AuthResponse } from './types'

/**
 * The backend's address. Exported for the one page navigation to it: Google sign-in.
 * The Docker image sets it when the container starts, through /config.js, so one image works
 * with any API; development and tests use VITE_API_URL from the build.
 */
export const API = window.AUTHCORE_CONFIG?.apiUrl || import.meta.env.VITE_API_URL
if (!API) {
  throw new Error(
    'The API address is not set: copy frontend/.env.example to frontend/.env.local, or give the container API_URL',
  )
}

// The access token lives in memory only: never in localStorage or sessionStorage, where
// an XSS bug could read it. The refresh token is an HttpOnly cookie JavaScript can't see.
let accessToken: string | null = null

export function setAccessToken(token: string | null): void {
  accessToken = token
}

export function hasAccessToken(): boolean {
  return accessToken !== null
}

// Called when a request found the session over and refreshing didn't help.
let loggedOutHandler: () => void = () => {}

export function onLoggedOut(handler: () => void): () => void {
  loggedOutHandler = handler
  return () => {
    if (loggedOutHandler === handler) loggedOutHandler = () => {}
  }
}

let refreshing: Promise<string | null> | null = null

/**
 * Trades the refresh cookie for a new access token, or null when there's no session.
 * Each refresh cookie works once, so only one refresh runs at a time: callers share the
 * promise. (Tabs are fine: the backend accepts a replaced cookie for 10 more seconds.)
 */
export function refresh(): Promise<string | null> {
  refreshing ??= fetch(`${API}/api/v1/auth/refresh`, { method: 'POST', credentials: 'include' })
    .then(async (res) => (res.ok ? (((await res.json()) as AuthResponse).accessToken ?? null) : null))
    .catch(() => null)
    .then((token) => {
      accessToken = token
      return token
    })
    .finally(() => {
      refreshing = null
    })
  return refreshing
}

type Body = Record<string, unknown>
type ApiInit = Omit<RequestInit, 'body'> & { body?: Body }

/** Calls the API: adds the access token, refreshes it once on a 401, and throws ApiError. */
export async function api<T>(path: string, init: ApiInit = {}, retried = false): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body) headers.set('Content-Type', 'application/json')
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`)

  let res: Response
  try {
    res = await fetch(`${API}${path}`, {
      ...init,
      headers,
      body: init.body ? JSON.stringify(init.body) : undefined,
      // Without it the browser drops the cookies of cross-origin answers.
      credentials: 'include',
    })
  } catch (cause) {
    throw ApiError.network(cause)
  }

  // An expired or ended access token: refresh once, then try again. The /auth endpoints
  // ignore the access token, so a 401 there is the answer itself (e.g. a wrong password).
  if (res.status === 401 && !retried && !path.startsWith('/api/v1/auth/')) {
    if (await refresh()) return api<T>(path, init, true)
    loggedOutHandler()
  }
  if (!res.ok) throw await ApiError.from(res)

  const text = await res.text()
  return (text ? JSON.parse(text) : undefined) as T
}
