import { Navigate, createBrowserRouter, type RouteObject } from 'react-router'
import { AccountLayout } from '@/components/layout/AccountLayout'
import { AppLayout } from '@/components/layout/AppLayout'
import { AuthLayout } from '@/components/layout/AuthLayout'
import { ComingSoon } from '@/components/layout/ComingSoon'
import { CheckEmailPage } from '@/features/auth/CheckEmailPage'
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage'
import { LoginPage } from '@/features/auth/LoginPage'
import { RegisterPage } from '@/features/auth/RegisterPage'
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage'
import { TwoFactorPlaceholder } from '@/features/auth/TwoFactorPlaceholder'
import { VerifyEmailPage } from '@/features/auth/VerifyEmailPage'
import { GuestOnly, RequireAuth } from '@/lib/auth/guards'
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
        children: [
          {
            element: <GuestOnly />,
            children: [
              { path: 'login', element: <LoginPage /> },
              { path: 'login/2fa', element: <TwoFactorPlaceholder /> },
              { path: 'register', element: <RegisterPage /> },
              { path: 'check-email', element: <CheckEmailPage /> },
              { path: 'forgot-password', element: <ForgotPasswordPage /> },
              { path: 'reset-password', element: <ResetPasswordPage /> },
            ],
          },
          // Anyone: the link may be opened while logged in, or in another browser.
          { path: 'verify-email', element: <VerifyEmailPage /> },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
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
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]

export const router = createBrowserRouter(routes)
