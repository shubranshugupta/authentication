import { safeNext } from './redirect'

// The backend's Google sign-in can't carry ?next= through Google and back, so the page to
// return to waits in this tab's sessionStorage meanwhile. Only a path: no token, ever.
const KEY = 'authcore:google-next'

/** Before leaving for Google. */
export function rememberGoogleNext(next: string | null | undefined): void {
  const path = safeNext(next)
  try {
    if (path) sessionStorage.setItem(KEY, path)
    else sessionStorage.removeItem(KEY)
  } catch {
    // Storage blocked: the user lands on the account page instead.
  }
}

/** Back from Google: the page to go on to, checked again since storage can be edited. */
export function readGoogleNext(): string | null {
  try {
    return safeNext(sessionStorage.getItem(KEY))
  } catch {
    return null
  }
}

export function forgetGoogleNext(): void {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // Nothing to forget.
  }
}
