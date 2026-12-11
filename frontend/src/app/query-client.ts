import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError, ErrorCode, isApiError } from '@/lib/api/errors'
import { ME_QUERY_KEY } from '@/lib/auth/context'

const MAX_RETRIES = 2

/** Retrying a 4xx never helps (a 401, a 404, a 409): only network errors and 5xx. */
function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false
  return failureCount < MAX_RETRIES
}

export function createQueryClient() {
  // 403 ACCESS_DENIED: the role changed since the app loaded it, e.g. another admin made
  // this one a user. Reloading the profile updates the role, and RequireAdmin moves on.
  const onError = (error: unknown) => {
    if (!isApiError(error, ErrorCode.ACCESS_DENIED)) return
    toast.error('You don’t have access to that any more.', { id: 'access-denied' })
    void client.invalidateQueries({ queryKey: ME_QUERY_KEY })
  }
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: { retry: shouldRetry, refetchOnWindowFocus: false, staleTime: 30_000 },
      mutations: { retry: false },
    },
  })
  return client
}
