import { api } from './client'
import type { Message, Session } from './types'

export const SESSIONS_QUERY_KEY = ['sessions'] as const

const SESSIONS = '/api/v1/users/me/sessions'

export const listSessions = () => api<Session[]>(SESSIONS)
export const endSession = (id: number) => api<Message>(`${SESSIONS}/${id}`, { method: 'DELETE' })
/** Every device, this one included. */
export const endAllSessions = () => api<Message>(SESSIONS, { method: 'DELETE' })
