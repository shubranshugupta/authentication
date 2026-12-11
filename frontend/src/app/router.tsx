import { Navigate, createBrowserRouter, type RouteObject } from 'react-router'
import { AccountLayout } from '@/components/layout/AccountLayout'
import { AppLayout } from '@/components/layout/AppLayout'
import { AuthLayout } from '@/components/layout/AuthLayout'
import { ComingSoon } from '@/components/layout/ComingSoon'
import { LoginPlaceholder } from '@/features/auth/LoginPlaceholder'
import { NotFoundPage } from './NotFoundPage'
import { RouteErrorPage } from './RouteErrorPage'

// The backend's emails link to /verify-email, /undo-email-change and /login/google:
// those paths must stay exactly as they are (frontend.md, section 2).
export const routes: RouteObject[] = [
  {
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <Navigate to="/account" replace /> },
      {
        element: <AuthLayout />,
        children: [{ path: 'login', element: <LoginPlaceholder /> }],
      },
      {
        element: <AppLayout />,
        children: [
          {
            path: 'account',
            element: <AccountLayout />,
            children: [
              { index: true, element: <ComingSoon title="Profile" step={4} /> },
              { path: 'security', element: <ComingSoon title="Security" step={4} /> },
              { path: 'sessions', element: <ComingSoon title="Sessions" step={4} /> },
              { path: 'email', element: <ComingSoon title="Email" step={4} /> },
              { path: 'delete', element: <ComingSoon title="Danger zone" step={4} /> },
            ],
          },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]

export const router = createBrowserRouter(routes)
