import { HttpResponse, http, type JsonBodyType } from 'msw'
import { setupServer } from 'msw/node'
import type { AdminUser, Lifetimes, Me, Session } from '@/lib/api/types'
import { DEFAULT_LIFETIMES } from '@/lib/settings'

// A small fake of the backend, enough for the frontend's flows. It keeps one browser's
// refresh cookie as `db.cookieSession`: the email of the user it belongs to, or null.

export const API = 'http://api.test'
/** The one token the fake CAPTCHA check accepts. */
export const CAPTCHA_TOKEN = 'captcha-passed'

/** `seq` is the order users were added in, like the backend's internal id; `id` is the public one. */
type FakeUser = Me & { seq: number; password: string; verified: boolean; locked: boolean; twoFactor: boolean }

/** The public id of the user added as number `seq`: a UUID, as the backend's are. */
export const publicId = (seq: number) => `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`

export const db = {
  users: new Map<string, FakeUser>(),
  cookieSession: null as string | null,
  accessTokens: new Map<string, string>(),
  verifyTokens: new Map<string, string>(),
  /** The logged-in user's sessions; the one with CURRENT_SESSION is this browser's. */
  sessions: [] as Omit<Session, 'current'>[],
  /** A pending email change: the new address and its code. */
  emailChange: null as { newEmail: string; code: string } | null,
  /** Undo links: token → the old address. */
  undoTokens: new Map<string, { oldEmail: string; currentEmail: string }>(),
  deletionCode: null as string | null,
  /** Two-factor authentication of the user with `twoFactor` on, or being set up. */
  totp: { pending: false, recoveryCodes: [] as string[] },
  /** Whether GET /settings says Google sign-in is on. */
  google: false,
  /** The CAPTCHA's site key, or null while it's off. Registering then needs CAPTCHA_TOKEN. */
  captchaSiteKey: null as string | null,
  /** The lifetimes GET /settings gives. */
  lifetimes: { ...DEFAULT_LIFETIMES } as Lifetimes,
  /** Google codes from /login/google#code=..., each for one user; each works once. */
  googleCodes: new Map<string, string>(),
  /** Set to make the 2FA login step answer TWO_FACTOR_LOGIN_EXPIRED. */
  challengeExpired: false,
  /** email → the reset code last sent to it. */
  resetCodes: new Map<string, string>(),
  calls: { refresh: 0, confirm: 0, resend: 0, logout: 0, resetRequest: 0, resetConfirm: 0, exchange: 0 },
}

let tokenCounter = 0
let userIds = 0

export function resetDb() {
  userIds = 0
  db.users.clear()
  db.cookieSession = null
  db.accessTokens.clear()
  db.verifyTokens.clear()
  db.resetCodes.clear()
  db.sessions = []
  db.emailChange = null
  db.undoTokens.clear()
  db.deletionCode = null
  db.totp = { pending: false, recoveryCodes: [] }
  db.challengeExpired = false
  db.google = false
  db.captchaSiteKey = null
  db.lifetimes = { ...DEFAULT_LIFETIMES }
  db.googleCodes.clear()
  db.calls = { refresh: 0, confirm: 0, resend: 0, logout: 0, resetRequest: 0, resetConfirm: 0, exchange: 0 }
}

export function addUser(overrides: Partial<FakeUser> = {}): FakeUser {
  const next = ++userIds
  const seq = overrides.seq ?? next
  const user: FakeUser = {
    seq,
    id: publicId(seq),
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

export const CURRENT_SESSION = 1

const CHROME_WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const SAFARI_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'

/** As if the user had logged in before: the browser holds a refresh cookie. Also on a phone. */
export function logInBrowser(email = 'jane@example.com') {
  db.cookieSession = email
  const now = Date.now()
  const iso = (msAgo: number) => new Date(now - msAgo).toISOString()
  db.sessions = [
    {
      id: 2,
      device: SAFARI_IPHONE,
      ip: '198.51.100.7',
      createdAt: iso(5 * 86400e3),
      lastUsedAt: iso(2 * 3600e3),
      expiresAt: iso(-25 * 86400e3),
    },
    {
      id: CURRENT_SESSION,
      device: CHROME_WINDOWS,
      ip: '203.0.113.4',
      createdAt: iso(86400e3),
      lastUsedAt: iso(60e3),
      expiresAt: iso(-29 * 86400e3),
    },
  ]
}

/** The app's code is always this one in the fake; each recovery code works once. */
export const APP_CODE = '123456'
export const RECOVERY_CODES = [...'abcdefghij'].map((letter) => `abcde-fghi${letter}`)

/** Turns two-factor authentication on for a user, with fresh recovery codes. */
export function enableTwoFactorFor(email = 'jane@example.com') {
  db.users.get(email)!.twoFactor = true
  db.totp = { pending: false, recoveryCodes: [...RECOVERY_CODES] }
}

const normalise = (code = '') => code.replace(/[\s-]/g, '').toLowerCase()

/** An app code, or an unused recovery code (used up). */
function checkCode(code: string | undefined, recoveryAllowed = true) {
  if (normalise(code) === APP_CODE) return true
  const index = recoveryAllowed ? db.totp.recoveryCodes.findIndex((c) => normalise(c) === normalise(code)) : -1
  if (index < 0) return false
  db.totp.recoveryCodes.splice(index, 1)
  return true
}

/** The cookie and every access token stop working, as when this session ends. */
function endThisSession() {
  db.cookieSession = null
  db.accessTokens.clear()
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

/** The user an access token belongs to, while its session lasts. */
function authUser(request: Request) {
  const token = request.headers.get('Authorization')?.replace('Bearer ', '') ?? ''
  const user = db.users.get(db.accessTokens.get(token) ?? '')
  return user && db.cookieSession === user.email ? { user, token } : null
}

const unauthorized = () => problem(401, 'INVALID_TOKEN')

/** Moves an account to another address everywhere the fake keeps it. */
function moveEmail(from: string, to: string) {
  const user = db.users.get(from)!
  db.users.delete(from)
  user.email = to
  db.users.set(to, user)
  for (const [token, email] of db.accessTokens) if (email === from) db.accessTokens.set(token, to)
  if (db.cookieSession === from) db.cookieSession = to
}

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

  http.post(`${API}/api/v1/auth/login/2fa`, async ({ request }) => {
    const { challenge, code } = (await request.json()) as Body
    const user = [...db.users.values()].find((u) => u.twoFactor)
    if (challenge !== 'challenge-1' || !user || db.challengeExpired) return problem(401, 'TWO_FACTOR_LOGIN_EXPIRED')
    if (!checkCode(code)) return problem(401, 'INVALID_CREDENTIALS')
    db.cookieSession = user.email
    return HttpResponse.json({ accessToken: issueToken(user.email) })
  }),

  http.get(`${API}/api/v1/auth/settings`, () =>
    HttpResponse.json({
      google: db.google,
      captcha: db.captchaSiteKey ? { provider: 'turnstile', siteKey: db.captchaSiteKey } : null,
      lifetimes: db.lifetimes,
    }),
  ),

  http.post(`${API}/api/v1/auth/oauth2/exchange`, async ({ request }) => {
    db.calls.exchange++
    const { code = '' } = (await request.json()) as Body
    const email = db.googleCodes.get(code)
    if (!email) return problem(400, 'INVALID_CODE')
    db.googleCodes.delete(code)
    const user = db.users.get(email)!
    if (user.twoFactor) return HttpResponse.json({ secondFactorRequired: true, challenge: 'challenge-1' })
    db.cookieSession = email
    return HttpResponse.json({ accessToken: issueToken(email) })
  }),

  http.post(`${API}/api/v1/auth/logout`, () => {
    db.calls.logout++
    db.cookieSession = null
    return HttpResponse.json({ msg: 'Logged out' })
  }),

  http.post(`${API}/api/v1/auth/register`, async ({ request }) => {
    const { email = '', password = '', firstName = '', lastName, captchaToken } = (await request.json()) as Body
    if (db.captchaSiteKey && captchaToken !== CAPTCHA_TOKEN) return problem(400, 'CAPTCHA_FAILED')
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

  http.post(`${API}/api/v1/auth/email-change/undo`, async ({ request }) => {
    const { token = '', password = '' } = (await request.json()) as Body
    const undo = db.undoTokens.get(token)
    if (!undo) return problem(400, 'INVALID_CODE')
    db.undoTokens.delete(token)
    moveEmail(undo.currentEmail, undo.oldEmail)
    db.users.get(undo.oldEmail)!.password = password
    endThisSession()
    return HttpResponse.json({
      msg: 'Your email was changed back and your password was reset. Every device was logged out.',
    })
  }),

  http.get(`${API}/api/v1/users/me`, ({ request }) => {
    const auth = authUser(request)
    if (!auth) return unauthorized()
    const { id, email, firstName, lastName, role, hasPassword } = auth.user
    return HttpResponse.json({ id, email, firstName, lastName, role, hasPassword })
  }),

  http.patch(`${API}/api/v1/users/me`, async ({ request }) => {
    const auth = authUser(request)
    if (!auth) return unauthorized()
    const { firstName, lastName } = (await request.json()) as Body
    if (firstName !== undefined) auth.user.firstName = firstName
    if (lastName !== undefined) auth.user.lastName = lastName.trim() ? lastName : null
    return HttpResponse.json({ msg: 'User info updated successfully.' })
  }),

  http.put(`${API}/api/v1/users/me/password`, async ({ request }) => {
    const auth = authUser(request)
    if (!auth) return unauthorized()
    const { currentPassword, newPassword = '' } = (await request.json()) as Body
    if (currentPassword !== auth.user.password) return problem(403, 'WRONG_PASSWORD')
    auth.user.password = newPassword
    db.accessTokens.delete(auth.token) // the old token stops working
    db.sessions = db.sessions.filter((s) => s.id === CURRENT_SESSION)
    return HttpResponse.json({ accessToken: issueToken(auth.user.email) })
  }),

  http.post(`${API}/api/v1/users/me/email`, async ({ request }) => {
    const auth = authUser(request)
    if (!auth) return unauthorized()
    const { currentPassword, newEmail = '' } = (await request.json()) as Body
    if (currentPassword !== auth.user.password) return problem(403, 'WRONG_PASSWORD')
    if (newEmail === auth.user.email)
      return problem(409, 'EMAIL_CHANGE_REFUSED', { detail: 'This is already your email.' })
    if (db.users.has(newEmail)) return problem(409, 'USER_ALREADY_EXISTS')
    if (db.emailChange?.newEmail === newEmail) return problem(409, 'TOKEN_ALREADY_EXISTS')
    db.emailChange = { newEmail, code: '87654321' }
    return HttpResponse.json({ msg: 'A code was sent to the new address.' })
  }),

  http.post(`${API}/api/v1/users/me/email/confirm`, async ({ request }) => {
    const auth = authUser(request)
    if (!auth) return unauthorized()
    const { otp } = (await request.json()) as Body
    if (!db.emailChange || db.emailChange.code !== otp) return problem(400, 'INVALID_CODE')
    const oldEmail = auth.user.email
    const { newEmail } = db.emailChange
    db.emailChange = null
    moveEmail(oldEmail, newEmail)
    db.undoTokens.set('undo-1', { oldEmail, currentEmail: newEmail })
    return HttpResponse.json({ msg: 'Email changed.' })
  }),

  http.post(`${API}/api/v1/users/me/deletion`, ({ request }) => {
    if (!authUser(request)) return unauthorized()
    if (db.deletionCode) return problem(409, 'TOKEN_ALREADY_EXISTS')
    db.deletionCode = '11112222'
    return HttpResponse.json({ msg: 'Delete account email sent.' })
  }),

  http.post(`${API}/api/v1/users/me/deletion/confirm`, async ({ request }) => {
    const auth = authUser(request)
    if (!auth) return unauthorized()
    const { otp, password } = (await request.json()) as Body
    if (otp !== db.deletionCode || password !== auth.user.password)
      return problem(400, 'INVALID_CODE', { detail: 'The code or the password is wrong, or the code has expired.' })
    db.users.delete(auth.user.email)
    endThisSession()
    return HttpResponse.json({ msg: 'User deleted successfully.' })
  }),

  http.get(`${API}/api/v1/users/me/sessions`, ({ request }) => {
    if (!authUser(request)) return unauthorized()
    return HttpResponse.json(db.sessions.map((s) => ({ ...s, current: s.id === CURRENT_SESSION })))
  }),

  http.delete(`${API}/api/v1/users/me/sessions/:id`, ({ request, params }) => {
    if (!authUser(request)) return unauthorized()
    const id = Number(params.id)
    if (!db.sessions.some((s) => s.id === id)) return problem(404, 'SESSION_NOT_FOUND')
    db.sessions = db.sessions.filter((s) => s.id !== id)
    if (id === CURRENT_SESSION) endThisSession()
    return HttpResponse.json({ msg: 'Session ended.' })
  }),

  http.delete(`${API}/api/v1/users/me/sessions`, ({ request }) => {
    if (!authUser(request)) return unauthorized()
    db.sessions = []
    endThisSession()
    return HttpResponse.json({ msg: 'Logged out of all devices.' })
  }),
]

handlers.push(
  http.get(`${API}/api/v1/users/me/2fa`, ({ request }) => {
    const auth = authUser(request)
    if (!auth) return unauthorized()
    const enabled = auth.user.twoFactor
    return HttpResponse.json({ enabled, recoveryCodesLeft: enabled ? db.totp.recoveryCodes.length : 0 })
  }),

  http.post(`${API}/api/v1/users/me/2fa/setup`, async ({ request }) => {
    const auth = authUser(request)
    if (!auth) return unauthorized()
    const { currentPassword } = (await request.json()) as Body
    if (currentPassword !== auth.user.password) return problem(403, 'WRONG_PASSWORD')
    if (auth.user.twoFactor) return problem(409, 'TWO_FACTOR_ALREADY_ENABLED')
    db.totp.pending = true
    const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP'
    return HttpResponse.json({
      secret,
      otpauthUri: `otpauth://totp/AuthCore:${encodeURIComponent(auth.user.email)}?secret=${secret}&issuer=AuthCore`,
    })
  }),

  http.post(`${API}/api/v1/users/me/2fa/enable`, async ({ request }) => {
    const auth = authUser(request)
    if (!auth) return unauthorized()
    const { code } = (await request.json()) as Body
    if (!db.totp.pending || auth.user.twoFactor) return problem(409, 'TWO_FACTOR_NOT_SET_UP')
    if (!checkCode(code, false)) return problem(400, 'INVALID_CODE')
    enableTwoFactorFor(auth.user.email)
    return HttpResponse.json({ recoveryCodes: db.totp.recoveryCodes })
  }),

  http.post(`${API}/api/v1/users/me/2fa/disable`, async ({ request }) => {
    const auth = authUser(request)
    if (!auth) return unauthorized()
    const { currentPassword, code } = (await request.json()) as Body
    if (currentPassword !== auth.user.password) return problem(403, 'WRONG_PASSWORD')
    if (!auth.user.twoFactor) return problem(409, 'TWO_FACTOR_NOT_ENABLED')
    if (!checkCode(code)) return problem(400, 'INVALID_CODE')
    auth.user.twoFactor = false
    db.totp = { pending: false, recoveryCodes: [] }
    return HttpResponse.json({ msg: 'Two-factor authentication is off.' })
  }),

  http.post(`${API}/api/v1/users/me/2fa/recovery-codes`, async ({ request }) => {
    const auth = authUser(request)
    if (!auth) return unauthorized()
    const { currentPassword, code } = (await request.json()) as Body
    if (currentPassword !== auth.user.password) return problem(403, 'WRONG_PASSWORD')
    if (!auth.user.twoFactor) return problem(409, 'TWO_FACTOR_NOT_ENABLED')
    if (!checkCode(code)) return problem(400, 'INVALID_CODE')
    db.totp.recoveryCodes = RECOVERY_CODES.map((c) => c.replace('abcd', 'wxyz'))
    return HttpResponse.json({ recoveryCodes: db.totp.recoveryCodes })
  }),
)

/** The logged-in admin, or the 401/403 the backend answers instead. */
function authAdmin(request: Request) {
  const auth = authUser(request)
  if (!auth) return { refused: unauthorized() }
  if (auth.user.role !== 'ADMIN') return { refused: problem(403, 'ACCESS_DENIED') }
  return { admin: auth.user }
}

const toAdminUser = (u: FakeUser): AdminUser => ({
  id: u.id,
  email: u.email,
  firstName: u.firstName,
  lastName: u.lastName,
  role: u.role,
  emailVerified: u.verified,
  locked: u.locked,
  twoFactorEnabled: u.twoFactor,
  createdAt: new Date(Date.UTC(2026, 0, u.seq)).toISOString(),
  updatedAt: new Date(Date.UTC(2026, 5, u.seq)).toISOString(),
})

const userById = (id: unknown) => [...db.users.values()].find((u) => u.id === id)

/** An admin action: the admin's password, then the user, then the change. */
function adminAction(
  method: 'post' | 'put',
  path: string,
  change: (user: FakeUser, admin: FakeUser, body: Body) => Response | void,
) {
  return http[method](`${API}/api/v1/admin/users/:id/${path}`, async ({ request, params }) => {
    const { admin, refused } = authAdmin(request)
    if (refused) return refused
    const body = (await request.json()) as Body
    if (body.password !== admin.password) return problem(403, 'WRONG_PASSWORD')
    const user = userById(params.id)
    if (!user) return problem(404, 'USER_NOT_FOUND')
    return change(user, admin, body) ?? HttpResponse.json(toAdminUser(user))
  })
}

const notOnSelf = (user: FakeUser, admin: FakeUser) =>
  user.id === admin.id ? problem(409, 'ADMIN_ACTION_REFUSED', { detail: 'Admins can’t do this to themselves.' }) : null

handlers.push(
  http.get(`${API}/api/v1/admin/users`, ({ request }) => {
    const { refused } = authAdmin(request)
    if (refused) return refused
    const url = new URL(request.url)
    const page = Number(url.searchParams.get('page') ?? 0)
    const size = Number(url.searchParams.get('size') ?? 20)
    const all = [...db.users.values()].sort((a, b) => a.seq - b.seq)
    return HttpResponse.json({
      users: all.slice(page * size, page * size + size).map(toAdminUser),
      page,
      size,
      totalElements: all.length,
      totalPages: Math.ceil(all.length / size),
    })
  }),

  http.get(`${API}/api/v1/admin/users/:id`, ({ request, params }) => {
    const { refused } = authAdmin(request)
    if (refused) return refused
    const user = userById(params.id)
    return user ? HttpResponse.json(toAdminUser(user)) : problem(404, 'USER_NOT_FOUND')
  }),

  adminAction('post', 'lock', (user, admin) => {
    const no = notOnSelf(user, admin)
    if (no) return no
    user.locked = true
  }),
  adminAction('post', 'unlock', (user) => {
    user.locked = false
  }),
  adminAction('post', 'logout', (user) => {
    if (db.cookieSession === user.email) endThisSession()
    return HttpResponse.json({ msg: 'Logged out of every device.' })
  }),
  adminAction('put', 'role', (user, admin, { role }) => {
    const no = notOnSelf(user, admin)
    if (no) return no
    user.role = role === 'ADMIN' ? 'ADMIN' : 'USER'
  }),
  adminAction('post', '2fa/disable', (user, admin) => {
    const no = notOnSelf(user, admin)
    if (no) return no
    if (!user.twoFactor)
      return problem(409, 'ADMIN_ACTION_REFUSED', { detail: 'Two-factor authentication is off for this user already.' })
    user.twoFactor = false
  }),
)

export const server = setupServer(...handlers)
