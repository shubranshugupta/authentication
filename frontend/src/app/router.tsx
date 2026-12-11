import { Navigate, createBrowserRouter, type RouteObject } from 'react-router'
import { AccountLayout } from '@/components/layout/AccountLayout'
import { AppLayout } from '@/components/layout/AppLayout'
import { AuthLayout } from '@/components/layout/AuthLayout'
import { FullPageLoader } from '@/components/layout/FullPageLoader'
import { GoodbyePage } from '@/features/account/GoodbyePage'
import { UndoEmailChangePage } from '@/features/account/UndoEmailChangePage'
import { CheckEmailPage } from '@/features/auth/CheckEmailPage'
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage'
import { GoogleSignInPage } from '@/features/auth/GoogleSignInPage'
import { LoginPage } from '@/features/auth/LoginPage'
import { RegisterPage } from '@/features/auth/RegisterPage'
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage'
import { TwoFactorPage } from '@/features/auth/TwoFactorPage'
import { VerifyEmailPage } from '@/features/auth/VerifyEmailPage'
import { GuestOnly, RequireAdmin, RequireAuth } from '@/lib/auth/guards'
import { NotFoundPage } from './NotFoundPage'
import { RouteErrorPage } from './RouteErrorPage'

// The backend's emails link to /verify-email, /undo-email-change and /login/google:
// those paths must stay exactly as they are (frontend.md, section 2).
export const routes: RouteObject[] = [
  {
    errorElement: <RouteErrorPage />,
    hydrateFallbackElement: <FullPageLoader />,
    children: [
      { index: true, element: <Navigate to="/account" replace /> },
      {
        element: <AuthLayout />,
        children: [
          {
            element: <GuestOnly />,
            children: [
              { path: 'login', element: <LoginPage /> },
              { path: 'login/2fa', element: <TwoFactorPage /> },
              // Back from Google. A logged-in browser goes on to its account, leaving the code.
              { path: 'login/google', element: <GoogleSignInPage /> },
              { path: 'register', element: <RegisterPage /> },
              { path: 'check-email', element: <CheckEmailPage /> },
            ],
          },
          // Anyone: opened from an email, maybe while logged in or in another browser.
          { path: 'verify-email', element: <VerifyEmailPage /> },
          { path: 'undo-email-change', element: <UndoEmailChangePage /> },
          // Anyone: a Google account sets its first password this way while logged in.
          { path: 'forgot-password', element: <ForgotPasswordPage /> },
          { path: 'reset-password', element: <ResetPasswordPage /> },
          { path: 'goodbye', element: <GoodbyePage /> },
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
                // Loaded when first opened, so the login page doesn't wait for them.
                children: [
                  {
                    index: true,
                    lazy: async () => ({ Component: (await import('@/features/account/ProfilePage')).ProfilePage }),
                  },
                  {
                    path: 'security',
                    lazy: async () => ({ Component: (await import('@/features/account/SecurityPage')).SecurityPage }),
                  },
                  {
                    path: 'sessions',
                    lazy: async () => ({ Component: (await import('@/features/sessions/SessionsPage')).SessionsPage }),
                  },
                  {
                    path: 'email',
                    lazy: async () => ({ Component: (await import('@/features/account/EmailPage')).EmailPage }),
                  },
                  {
                    path: 'delete',
                    lazy: async () => ({
                      Component: (await import('@/features/account/DeleteAccountPage')).DeleteAccountPage,
                    }),
                  },
                ],
              },
              {
                path: 'admin',
                element: <RequireAdmin />,
                children: [
                  { index: true, element: <Navigate to="/admin/users" replace /> },
                  {
                    path: 'users',
                    lazy: async () => ({ Component: (await import('@/features/admin/UsersPage')).UsersPage }),
                  },
                  {
                    path: 'users/:id',
                    lazy: async () => ({ Component: (await import('@/features/admin/UserPage')).UserPage }),
                  },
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
