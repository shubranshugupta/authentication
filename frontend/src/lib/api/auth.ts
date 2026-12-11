import { API, api } from './client'
import type {
  AuthResponse,
  LoginRequest,
  Message,
  RegisterRequest,
  SecondFactorRequest,
  ResetPasswordRequest,
  SignInProviders,
  UndoEmailChangeRequest,
} from './types'

const AUTH = '/api/v1/auth'
const post = <T>(path: string, body?: Record<string, unknown>) => api<T>(`${AUTH}${path}`, { method: 'POST', body })

export const login = (body: LoginRequest) => post<AuthResponse>('/login', body)
/** The second step of a login: a code from the app, or a recovery code. */
export const completeLogin = (body: SecondFactorRequest) => post<AuthResponse>('/login/2fa', body)
export const register = (body: RegisterRequest) => post<Message>('/register', body)
export const logout = () => post<Message>('/logout')
export const resendVerification = (email: string) => post<Message>('/email-verification', { email })
export const confirmEmail = (token: string) => post<Message>('/email-verification/confirm', { token })
export const requestPasswordReset = (email: string) => post<Message>('/password-reset', { email })
export const resetPassword = (body: ResetPasswordRequest) => post<Message>('/password-reset/confirm', body)
export const undoEmailChange = (body: UndoEmailChangeRequest) => post<Message>('/email-change/undo', body)
export const PROVIDERS_QUERY_KEY = ['providers'] as const
export const getProviders = () => api<SignInProviders>(`${AUTH}/providers`)
/** Finishes a Google sign-in with the one-minute code from /login/google#code=... */
export const exchangeGoogleCode = (code: string) => post<AuthResponse>('/oauth2/exchange', { code })
/** Not a fetch: the browser goes there, then to Google, then back to /login/google. */
export const GOOGLE_SIGN_IN_URL = `${API}${AUTH}/oauth2/authorization/google`
