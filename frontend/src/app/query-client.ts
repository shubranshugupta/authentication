import { QueryClient } from '@tanstack/react-query'
import { ApiError } from '@/lib/api/errors'

const MAX_RETRIES = 2

/** Retrying a 4xx never helps (a 401, a 404, a 409): only network errors and 5xx. */
function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false
  return failureCount < MAX_RETRIES
}

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: shouldRetry, refetchOnWindowFocus: false, staleTime: 30_000 },
      mutations: { retry: false },
    },
  })
}
