import { createContext, useContext } from 'react'
import type { Me } from '@/lib/api/types'

export const ME_QUERY_KEY = ['me'] as const

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous'

export type AuthContextValue = {
  status: AuthStatus
  /** Set when status is "authenticated". */
  user: Me | null
  /**
   * Where to go after signOut(): the user left on purpose, so there's no page to come back
   * to. Null when the session ended on its own.
   */
  signedOutTo: string | null
  /** After login, the 2FA step or the Google exchange: stores the token and loads the user. */
  signIn: (accessToken: string) => Promise<void>
  /**
   * Logs out on the backend, clears this tab and tells the other tabs. RequireAuth then
   * goes to `to` (default /login). Pass it rather than navigating first: the router's
   * navigation is a transition, so the logout would render, and redirect, before it.
   */
  signOut: (options?: { to?: string }) => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>')
  return value
}
