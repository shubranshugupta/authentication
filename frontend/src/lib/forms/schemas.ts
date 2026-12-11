import { z } from 'zod'

// The backend's input rules (frontend.md, section 2), so most mistakes show before a request.

const utf8Bytes = (value: string) => new TextEncoder().encode(value).length
/** Code points, as the backend counts them: an emoji is one character, not two. */
const characters = (value: string) => [...value].length

export const PASSWORD_MIN_CHARACTERS = 12
export const PASSWORD_MAX_BYTES = 72

export const email = z
  .string()
  .trim()
  .min(1, 'Enter your email')
  .max(254, 'At most 254 characters')
  .pipe(z.email('Enter a valid email address'))

/** A new password: registration, reset, change. */
export const newPassword = z
  .string()
  .refine((v) => characters(v) >= PASSWORD_MIN_CHARACTERS, `At least ${PASSWORD_MIN_CHARACTERS} characters`)
  .refine(
    (v) => utf8Bytes(v) <= PASSWORD_MAX_BYTES,
    `Too long: at most ${PASSWORD_MAX_BYTES} bytes. Emoji and accented letters take 2–4 each.`,
  )

/** An existing password: only required. It may predate the current rules. */
export const currentPassword = z.string().min(1, 'Enter your password').max(256, 'At most 256 characters')

export const firstName = z.string().trim().min(1, 'Enter your first name').max(100, 'At most 100 characters')
export const lastName = z.string().trim().max(100, 'At most 100 characters')

/** The 8-digit code of an email: password reset, email change, account deletion. */
export const emailedCode = z.string().regex(/^\d{8}$/, 'Enter the 8 digits from the email')

/** The 6 digits an authenticator app shows. */
export const appCode = z.string().regex(/^\d{6}$/, 'Enter the 6 digits from your app')

/**
 * A recovery code as the backend reads it: spaces and hyphens don't count, nor does case.
 * Its letters are a–z and 2–7, so "xxxxx-xxxxx" with no 0, 1, 8 or 9.
 */
export const recoveryCode = z
  .string()
  .transform((v) => v.replace(/[\s-]/g, '').toLowerCase())
  .pipe(z.string().regex(/^[a-z2-7]{10}$/, 'A recovery code looks like abcde-23456'))

/** Where either works: the app's 6 digits, or a recovery code (turning 2FA off, new codes). */
export const appOrRecoveryCode = z
  .string()
  .transform((v) => v.replace(/[\s-]/g, '').toLowerCase())
  .pipe(z.string().regex(/^(\d{6}|[a-z2-7]{10})$/, 'Enter the 6 digits from your app, or a recovery code'))

/** For a new password typed twice: .refine(...passwordsMatch) on the form's schema. */
export const passwordsMatch: [
  check: (v: { password: string; confirmPassword: string }) => boolean,
  params: { path: string[]; message: string },
] = [(v) => v.password === v.confirmPassword, { path: ['confirmPassword'], message: 'The passwords don’t match' }]

/** For the live hint under a new password. */
export function passwordProblems(value: string) {
  return {
    tooShort: characters(value) < PASSWORD_MIN_CHARACTERS,
    tooLong: utf8Bytes(value) > PASSWORD_MAX_BYTES,
  }
}
