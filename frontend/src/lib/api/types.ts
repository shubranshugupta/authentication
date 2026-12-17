// The API's shapes, as the backend sends them (frontend.md, section 7). Dates are ISO-8601
// strings in UTC.

export type Role = 'USER' | 'ADMIN'

/** Login, refresh, the 2FA step and the Google exchange. */
export type AuthResponse = { accessToken?: string; secondFactorRequired?: boolean; challenge?: string }

/** GET /api/v1/users/me. `id` is the public id (a UUID), the `sub` of the access token. */
export type Me = {
  id: string
  email: string
  firstName: string
  lastName: string | null
  role: Role
  hasPassword: boolean
}

/** GET /api/v1/auth/settings: what the app needs to know before anyone logs in. */
export type PublicSettings = {
  google: boolean
  /** The CAPTCHA on the registration form; null while it's off. */
  captcha: { provider: 'turnstile'; siteKey: string } | null
  /** ISO 8601 durations, e.g. "PT15M" or "P7D": the times the pages tell users. */
  lifetimes: Lifetimes
}

export type Lifetimes = {
  verificationLink: string
  passwordResetCode: string
  accountDeletionCode: string
  emailChangeCode: string
  emailChangeUndoLink: string
  sessionIdle: string
  sessionMax: string
}

export type Session = {
  id: number
  device: string | null
  ip: string
  createdAt: string
  lastUsedAt: string
  expiresAt: string
  current: boolean
}

export type TwoFactorStatus = { enabled: boolean; recoveryCodesLeft: number }
export type TotpSetup = { secret: string; otpauthUri: string }
export type RecoveryCodes = { recoveryCodes: string[] }

export type Message = { msg: string }

export type AdminUser = {
  /** The public id (a UUID): the `sub` of their access tokens, and the {id} of the admin API. */
  id: string
  email: string
  firstName: string
  lastName: string | null
  role: Role
  emailVerified: boolean
  locked: boolean
  twoFactorEnabled: boolean
  createdAt: string
  updatedAt: string
}

export type AdminUserPage = {
  users: AdminUser[]
  page: number
  size: number
  totalElements: number
  totalPages: number
}

/** Every error answer: a ProblemDetail with a stable `code`. */
export type Problem = {
  status: number
  code: string
  msg?: string
  detail?: string
  errors?: Record<string, string>
  traceId?: string
}

// Request bodies.
export type LoginRequest = { email: string; password: string }
export type SecondFactorRequest = { challenge: string; code: string }
export type RegisterRequest = {
  firstName: string
  lastName?: string
  email: string
  password: string
  /** The CAPTCHA widget's token, while the CAPTCHA is on. */
  captchaToken?: string
}
export type ResetPasswordRequest = { email: string; otp: string; password: string }
export type UndoEmailChangeRequest = { token: string; password: string }
/** Both optional: only what's given changes. An empty lastName removes it. */
export type UpdateProfileRequest = { firstName?: string; lastName?: string }
export type ChangePasswordRequest = { currentPassword: string; newPassword: string }
export type ChangeEmailRequest = { currentPassword: string; newEmail: string }
export type DeleteAccountRequest = { otp: string; password: string }
