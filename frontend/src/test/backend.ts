import { HttpResponse, http, type JsonBodyType } from 'msw'
import { setupServer } from 'msw/node'
import type { Me } from '@/lib/api/types'

// A small fake of the backend, enough for the frontend's flows. It keeps one browser's
// refresh cookie as `db.cookieSession`: the email of the user it belongs to, or null.

export const API = 'http://api.test'

type FakeUser = Me & { password: string; verified: boolean; locked: boolean; twoFactor: boolean }

export const db = {
  users: new Map<string, FakeUser>(),
  cookieSession: null as string | null,
  accessTokens: new Map<string, string>(),
  verifyTokens: new Map<string, string>(),
  /** email → the reset code last sent to it. */
  resetCodes: new Map<string, string>(),
  calls: { refresh: 0, confirm: 0, resend: 0, logout: 0, resetRequest: 0, resetConfirm: 0 },
}

let tokenCounter = 0

export function resetDb() {
  db.users.clear()
  db.cookieSession = null
  db.accessTokens.clear()
  db.verifyTokens.clear()
  db.resetCodes.clear()
  db.calls = { refresh: 0, confirm: 0, resend: 0, logout: 0, resetRequest: 0, resetConfirm: 0 }
}

export function addUser(overrides: Partial<FakeUser> = {}): FakeUser {
  const user: FakeUser = {
    email: 'jane@example.com',
    firstName: 'Jane',
    lastName: 'Doe',
    role: 'USER',
    hasPassword: true,
    password: 'correct-horse-battery',
    verified: true,
    locked: false,
    twoFactor: false,
    ...overrides,
  }
  db.users.set(user.email, user)
  return user
}

/** As if the user had logged in before: the browser holds a refresh cookie. */
export function logInBrowser(email = 'jane@example.com') {
  db.cookieSession = email
}

export function problem(status: number, code: string, extra: Record<string, JsonBodyType> = {}, headers?: HeadersInit) {
  return HttpResponse.json({ status, code, msg: code, ...extra }, { status, headers })
}

function issueToken(email: string) {
  const token = `access-${++tokenCounter}`
  db.accessTokens.set(token, email)
  return token
}

type Body = Record<string, string | undefined>

export const handlers = [
  http.post(`${API}/api/v1/auth/refresh`, () => {
    db.calls.refresh++
    if (!db.cookieSession) return problem(400, 'MISSING_COOKIE')
    return HttpResponse.json({ accessToken: issueToken(db.cookieSession) })
  }),

  http.post(`${API}/api/v1/auth/login`, async ({ request }) => {
    const { email = '', password } = (await request.json()) as Body
    const user = db.users.get(email.toLowerCase())
    if (!user || user.password !== password) return problem(401, 'INVALID_CREDENTIALS')
    if (user.locked) return problem(403, 'ACCOUNT_LOCKED')
    if (!user.verified) return problem(403, 'ACCOUNT_DISABLED')
    if (user.twoFactor) return HttpResponse.json({ secondFactorRequired: true, challenge: 'challenge-1' })
    db.cookieSession = user.email
    return HttpResponse.json({ accessToken: issueToken(user.email) })
  }),

  http.post(`${API}/api/v1/auth/logout`, () => {
    db.calls.logout++
    db.cookieSession = null
    return HttpResponse.json({ msg: 'Logged out' })
  }),

  http.post(`${API}/api/v1/auth/register`, async ({ request }) => {
    const { email = '', password = '', firstName = '', lastName } = (await request.json()) as Body
    if (db.users.has(email)) return problem(409, 'USER_ALREADY_EXISTS')
    if ([...password].length < 12)
      return problem(400, 'INVALID_INPUT', { errors: { password: 'must be at least 12 characters' } })
    addUser({ email, password, firstName, lastName: lastName ?? null, verified: false })
    db.verifyTokens.set(`verify-${email}`, email)
    return HttpResponse.json({ msg: 'Verification email sent' })
  }),

  http.post(`${API}/api/v1/auth/email-verification`, () => {
    db.calls.resend++
    return HttpResponse.json({
      msg: "If an account with this email exists and isn't verified yet, a verification email has been sent.",
    })
  }),

  http.post(`${API}/api/v1/auth/email-verification/confirm`, async ({ request }) => {
    db.calls.confirm++
    const { token = '' } = (await request.json()) as Body
    const email = db.verifyTokens.get(token)
    if (!email) return problem(400, 'INVALID_CODE')
    db.verifyTokens.delete(token)
    db.users.get(email)!.verified = true
    return HttpResponse.json({ msg: 'Email verified successfully' })
  }),

  http.post(`${API}/api/v1/auth/password-reset`, async ({ request }) => {
    db.calls.resetRequest++
    const { email = '' } = (await request.json()) as Body
    if (db.users.has(email)) db.resetCodes.set(email, '12345678')
    return HttpResponse.json({ msg: 'If an account with this email exists, a password reset email has been sent.' })
  }),

  http.post(`${API}/api/v1/auth/password-reset/confirm`, async ({ request }) => {
    db.calls.resetConfirm++
    const { email = '', otp, password = '' } = (await request.json()) as Body
    if (!db.resetCodes.has(email) || db.resetCodes.get(email) !== otp) return problem(400, 'INVALID_CODE')
    db.resetCodes.delete(email)
    db.users.get(email)!.password = password
    if (db.cookieSession === email) db.cookieSession = null // ends every session
    return HttpResponse.json({ msg: 'Password reset successfully' })
  }),

  http.get(`${API}/api/v1/users/me`, ({ request }) => {
    const token = request.headers.get('Authorization')?.replace('Bearer ', '') ?? ''
    const user = db.users.get(db.accessTokens.get(token) ?? '')
    if (!user || db.cookieSession !== user.email)
      return problem(401, token ? 'INVALID_TOKEN' : 'AUTHENTICATION_REQUIRED')
    const { email, firstName, lastName, role, hasPassword } = user
    return HttpResponse.json({ email, firstName, lastName, role, hasPassword })
  }),
]

export const server = setupServer(...handlers)
