import { useQuery } from '@tanstack/react-query'
import { getSettings } from '@/lib/api/auth'
import type { Lifetimes } from '@/lib/api/types'
import { formatDuration } from '@/lib/format'

export const SETTINGS_QUERY_KEY = ['settings'] as const

/**
 * GET /auth/settings: Google sign-in, the CAPTCHA and the lifetimes the pages mention.
 * Backend settings don't change while the page is open, so it's loaded once.
 */
export function useSettings() {
  return useQuery({
    queryKey: SETTINGS_QUERY_KEY,
    queryFn: getSettings,
    staleTime: Infinity,
    retry: 1,
  })
}

/** The backend's defaults, said while the settings load or if they can't be loaded. */
export const DEFAULT_LIFETIMES: Lifetimes = {
  verificationLink: 'PT24H',
  passwordResetCode: 'PT15M',
  accountDeletionCode: 'PT10M',
  emailChangeCode: 'PT15M',
  emailChangeUndoLink: 'P7D',
  sessionIdle: 'P7D',
  sessionMax: 'P30D',
}

/** A lifetime in words, e.g. "15 minutes", as the backend is set up. */
export function useLifetime(name: keyof Lifetimes): string {
  const { data } = useSettings()
  const given = data?.lifetimes?.[name]
  return (given && formatDuration(given)) || formatDuration(DEFAULT_LIFETIMES[name])!
}
