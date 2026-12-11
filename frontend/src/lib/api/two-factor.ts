import { api } from './client'
import type { Message, RecoveryCodes, TotpSetup, TwoFactorStatus } from './types'

const TWO_FACTOR = '/api/v1/users/me/2fa'

export const TWO_FACTOR_QUERY_KEY = ['two-factor'] as const

export const getTwoFactorStatus = () => api<TwoFactorStatus>(TWO_FACTOR)
/** Needs the password. A new secret for the app; nothing changes at login until enable. */
export const setUpTwoFactor = (currentPassword: string) =>
  api<TotpSetup>(`${TWO_FACTOR}/setup`, { method: 'POST', body: { currentPassword } })
/** Turns it on with the app's first code. The recovery codes are shown this once. */
export const enableTwoFactor = (code: string) =>
  api<RecoveryCodes>(`${TWO_FACTOR}/enable`, { method: 'POST', body: { code } })
export const disableTwoFactor = (body: { currentPassword: string; code: string }) =>
  api<Message>(`${TWO_FACTOR}/disable`, { method: 'POST', body })
/** The old recovery codes stop working. */
export const renewRecoveryCodes = (body: { currentPassword: string; code: string }) =>
  api<RecoveryCodes>(`${TWO_FACTOR}/recovery-codes`, { method: 'POST', body })
