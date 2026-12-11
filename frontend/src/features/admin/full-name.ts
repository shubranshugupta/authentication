import type { AdminUser } from '@/lib/api/types'

/** "Jane Doe", or "Jane" without a last name. */
export const fullName = (user: Pick<AdminUser, 'firstName' | 'lastName'>) =>
  [user.firstName, user.lastName].filter(Boolean).join(' ')
