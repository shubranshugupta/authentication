import { api } from './client'
import type { AuthResponse, LoginRequest, Message, RegisterRequest, SignInProviders } from './types'

const AUTH = '/api/v1/auth'
const post = <T>(path: string, body?: Record<string, unknown>) => api<T>(`${AUTH}${path}`, { method: 'POST', body })

export const login = (body: LoginRequest) => post<AuthResponse>('/login', body)
export const register = (body: RegisterRequest) => post<Message>('/register', body)
export const logout = () => post<Message>('/logout')
export const resendVerification = (email: string) => post<Message>('/email-verification', { email })
export const confirmEmail = (token: string) => post<Message>('/email-verification/confirm', { token })
export const getProviders = () => api<SignInProviders>(`${AUTH}/providers`)
