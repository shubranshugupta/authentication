import { api } from './client'
import type {
  AuthResponse,
  ChangeEmailRequest,
  ChangePasswordRequest,
  DeleteAccountRequest,
  Me,
  Message,
  UpdateProfileRequest,
} from './types'

const ME = '/api/v1/users/me'

export const getMe = () => api<Me>(ME)
export const updateProfile = (body: UpdateProfileRequest) => api<Message>(ME, { method: 'PATCH', body })
/** Logs out every other device; the answer's accessToken replaces this tab's, which stops working. */
export const changePassword = (body: ChangePasswordRequest) =>
  api<AuthResponse>(`${ME}/password`, { method: 'PUT', body })
export const requestEmailChange = (body: ChangeEmailRequest) => api<Message>(`${ME}/email`, { method: 'POST', body })
export const confirmEmailChange = (otp: string) =>
  api<Message>(`${ME}/email/confirm`, { method: 'POST', body: { otp } })
export const requestDeletion = () => api<Message>(`${ME}/deletion`, { method: 'POST' })
export const confirmDeletion = (body: DeleteAccountRequest) =>
  api<Message>(`${ME}/deletion/confirm`, { method: 'POST', body })
