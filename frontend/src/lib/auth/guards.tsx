import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router'
import { FullPageLoader } from '@/components/layout/FullPageLoader'
import { useAuth } from './context'
import { loginPath, safeNext } from './redirect'

/** Pages for logged-in users: others go to /login?next=<this page>, or to /login after logging out. */
export function RequireAuth() {
  const { status, signedOut } = useAuth()
  const location = useLocation()
  if (status === 'loading') return <FullPageLoader />
  if (status === 'anonymous')
    return <Navigate to={signedOut ? '/login' : loginPath(location.pathname + location.search)} replace />
  return <Outlet />
}

/** Admin pages. Sits inside RequireAuth. */
export function RequireAdmin() {
  const { user } = useAuth()
  if (user?.role !== 'ADMIN') return <Navigate to="/account" replace />
  return <Outlet />
}

/** Login, register and the like: a logged-in user goes on to `next`, or the account. */
export function GuestOnly() {
  const { status } = useAuth()
  const [params] = useSearchParams()
  if (status === 'loading') return <FullPageLoader />
  if (status === 'authenticated') return <Navigate to={safeNext(params.get('next')) ?? '/account'} replace />
  return <Outlet />
}
