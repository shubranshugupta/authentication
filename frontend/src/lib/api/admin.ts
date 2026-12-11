import { api } from './client'
import type { AdminUser, AdminUserPage, Message, Role } from './types'

const USERS = '/api/v1/admin/users'

/** Invalidate this to reload every admin view of users: the list pages and each user. */
export const ADMIN_USERS_QUERY_KEY = ['admin', 'users'] as const
export const adminUsersPageKey = (page: number, size: number) => [...ADMIN_USERS_QUERY_KEY, 'page', page, size] as const
export const adminUserKey = (id: number) => [...ADMIN_USERS_QUERY_KEY, 'user', id] as const

/** Users by id. Pages start at 0; the backend allows at most 100 a page. */
export const listUsers = (page: number, size: number) => api<AdminUserPage>(`${USERS}?page=${page}&size=${size}`)
export const getUser = (id: number) => api<AdminUser>(`${USERS}/${id}`)

// Every action that changes something needs the admin's own password: a stolen access
// token isn't enough. Each answers with the user as they are now, except logout.
const action = (id: number, path: string, password: string) =>
  api<AdminUser>(`${USERS}/${id}/${path}`, { method: 'POST', body: { password } })

export const lockUser = (id: number, password: string) => action(id, 'lock', password)
export const unlockUser = (id: number, password: string) => action(id, 'unlock', password)
export const disableUserTwoFactor = (id: number, password: string) => action(id, '2fa/disable', password)
export const logOutUser = (id: number, password: string) =>
  api<Message>(`${USERS}/${id}/logout`, { method: 'POST', body: { password } })
export const changeRole = (id: number, role: Role, password: string) =>
  api<AdminUser>(`${USERS}/${id}/role`, { method: 'PUT', body: { role, password } })
