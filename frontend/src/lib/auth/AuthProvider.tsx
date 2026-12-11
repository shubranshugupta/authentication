import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { logout } from '@/lib/api/auth'
import { hasAccessToken, onLoggedOut, refresh, setAccessToken } from '@/lib/api/client'
import { getMe } from '@/lib/api/users'
import { announceLogout, onOtherTabLogout } from './broadcast'
import { AuthContext, ME_QUERY_KEY, type AuthContextValue, type AuthStatus } from './context'

/** Whether this tab has a session: not known yet, yes, or no. */
type Session = 'checking' | 'active' | 'none'

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [session, setSession] = useState<Session>(() => (hasAccessToken() ? 'active' : 'checking'))
  const [signedOutTo, setSignedOutTo] = useState<string | null>(null)

  // On start, the refresh cookie says whether the user is still logged in. StrictMode
  // runs this twice in development; refresh() shares one request between the two.
  useEffect(() => {
    if (hasAccessToken()) return
    let current = true
    void refresh().then((token) => {
      if (current) setSession(token ? 'active' : 'none')
    })
    return () => {
      current = false
    }
  }, [])

  const me = useQuery({ queryKey: ME_QUERY_KEY, queryFn: getMe, enabled: session === 'active' })

  /** Forgets the session in this tab only. */
  const clearLocal = useCallback(() => {
    setAccessToken(null)
    setSession('none')
    queryClient.clear()
  }, [queryClient])

  // A request found the session over (ended elsewhere, expired, or the user was locked).
  useEffect(
    () =>
      onLoggedOut(() => {
        clearLocal()
        toast.info('Your session has ended. Please log in again.', { id: 'session-ended' })
      }),
    [clearLocal],
  )

  // A logout in another tab.
  useEffect(() => onOtherTabLogout(clearLocal), [clearLocal])

  const signIn = useCallback(
    async (accessToken: string) => {
      setAccessToken(accessToken)
      try {
        await queryClient.fetchQuery({ queryKey: ME_QUERY_KEY, queryFn: getMe })
      } catch (error) {
        setAccessToken(null)
        throw error
      }
      setSignedOutTo(null)
      setSession('active')
    },
    [queryClient],
  )

  const signOut = useCallback(
    async ({ to = '/login' }: { to?: string } = {}) => {
      try {
        await logout()
      } catch {
        // Log out here anyway. If the request never reached the backend, the cookie may
        // still open the session on the next page load, and the user can log out again.
      }
      setSignedOutTo(to)
      clearLocal()
      announceLogout()
    },
    [clearLocal],
  )

  const status: AuthStatus =
    session === 'checking' || (session === 'active' && me.isPending)
      ? 'loading'
      : session === 'active' && me.data
        ? 'authenticated'
        : 'anonymous'

  const value = useMemo<AuthContextValue>(
    () => ({ status, user: status === 'authenticated' ? (me.data ?? null) : null, signedOutTo, signIn, signOut }),
    [status, me.data, signedOutTo, signIn, signOut],
  )
  return <AuthContext value={value}>{children}</AuthContext>
}
