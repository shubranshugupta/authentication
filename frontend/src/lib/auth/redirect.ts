/**
 * The `next` page to go back to after logging in, only if it's a path inside the app.
 * A full URL, or "//evil.example", would make the login page an open redirect.
 */
export function safeNext(next: string | null | undefined): string | null {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return null
  try {
    const base = 'http://app.invalid'
    const url = new URL(next, base)
    return url.origin === base ? `${url.pathname}${url.search}${url.hash}` : null
  } catch {
    return null
  }
}

/** /login?next=..., to come back to `path` after logging in. */
export function loginPath(path?: string): string {
  const next = safeNext(path)
  return next && next !== '/' ? `/login?next=${encodeURIComponent(next)}` : '/login'
}
