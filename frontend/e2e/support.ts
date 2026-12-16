import { createHmac } from 'node:crypto'
import { expect, type Page } from '@playwright/test'

export const API_URL = process.env.E2E_API_URL ?? 'http://localhost:8080'
export const MAILPIT_URL = process.env.E2E_MAILPIT_URL ?? 'http://localhost:8025'
export const APP_URL = process.env.E2E_APP_URL ?? 'http://localhost:3000'
export const PASSWORD = 'e2e-password-12345'
/**
 * With the backend's CAPTCHA on: the token registering through the API sends. Cloudflare's
 * test secret key accepts only the token its test site keys give, XXXX.DUMMY.TOKEN.XXXX.
 */
const CAPTCHA_TOKEN = process.env.E2E_CAPTCHA_TOKEN

/** A new address for each test, so runs and parallel tests never share an account. */
export const uniqueEmail = (label: string) =>
  `e2e-${label}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`

type MailSummary = { ID: string }
/** Mailpit's view of an email. */
export type Mail = {
  From: { Name: string; Address: string }
  Subject: string
  Text: string
  HTML: string
  Inline: { ContentID: string; ContentType: string; Size: number }[]
}

/** The newest email to `to` whose subject contains `subject`, as text. */
export async function latestEmail(to: string, subject: string): Promise<string> {
  return (await latestMail(to, subject)).Text
}

/** The newest email to `to` whose subject contains `subject`, waiting up to 15 s for it. */
export async function latestMail(to: string, subject: string): Promise<Mail> {
  const query = encodeURIComponent(`to:"${to}" subject:"${subject}"`)
  let found: MailSummary | undefined
  await expect
    .poll(
      async () => {
        const res = await fetch(`${MAILPIT_URL}/api/v1/search?query=${query}`)
        found = ((await res.json()) as { messages?: MailSummary[] }).messages?.[0]
        return found
      },
      { message: `an email to ${to} about "${subject}"`, timeout: 15_000 },
    )
    .toBeTruthy()
  return (await (await fetch(`${MAILPIT_URL}/api/v1/message/${found!.ID}`)).json()) as Mail
}

/** The 8-digit code in an email. */
export const codeIn = (text: string) =>
  text
    .match(/\b(\d{4})[\s-]?(\d{4})\b/)!
    .slice(1)
    .join('')

async function post(path: string, body: unknown, allow: number[] = []) {
  // The backend refuses requests from origins it doesn't list; the app's own is listed.
  const res = await fetch(`${API_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: APP_URL },
    body: JSON.stringify(body),
  })
  expect(res.ok || allow.includes(res.status), `${path} answered ${res.status}`).toBe(true)
  return res.status
}

/**
 * A verified account made through the API, for tests about what comes after. A fixed
 * email (an admin's) may exist from a retry already: then it's used as it is.
 */
export async function createUser(label: string, email = uniqueEmail(label)) {
  const status = await post(
    '/api/v1/auth/register',
    { firstName: 'E2E', lastName: label, email, password: PASSWORD, captchaToken: CAPTCHA_TOKEN },
    [409],
  )
  if (status === 409) return { email, password: PASSWORD }
  const token = (await latestEmail(email, 'Verify')).match(/token=([^\s"<>]+)/)![1]
  await post('/api/v1/auth/email-verification/confirm', { token })
  return { email, password: PASSWORD }
}

export async function logIn(page: Page, email: string, password = PASSWORD) {
  await page.goto('/login')
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Log in', exact: true }).click()
}

export const accountMenu = (page: Page) => page.getByRole('button', { name: /^Account menu/ })

export async function logOut(page: Page) {
  await accountMenu(page).click()
  await page.getByRole('menuitem', { name: 'Log out' }).click()
  await expect(page).toHaveURL(/\/login$/)
}

// ---- an authenticator app: TOTP (RFC 6238), SHA-1, 6 digits, every 30 s

function base32(secret: string) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  const bits = [...secret].map((c) => alphabet.indexOf(c).toString(2).padStart(5, '0')).join('')
  return Buffer.from(bits.match(/.{8}/g)!.map((byte) => parseInt(byte, 2)))
}

function totp(secret: string, step: number) {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const hash = createHmac('sha1', base32(secret)).update(counter).digest()
  const offset = hash[19]! & 15
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}

const lastStep = new Map<string, number>()

/**
 * The app's next code. The backend takes each code once, and one step either side of
 * now: so the next unused step, waiting for it if it's more than one ahead.
 */
export async function nextCode(secret: string) {
  const now = () => Math.floor(Date.now() / 30_000)
  const step = Math.max((lastStep.get(secret) ?? 0) + 1, now())
  while (step > now() + 1) await new Promise((resolve) => setTimeout(resolve, 500))
  lastStep.set(secret, step)
  return totp(secret, step)
}
