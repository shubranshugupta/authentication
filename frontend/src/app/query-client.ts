import { QueryClient } from '@tanstack/react-query'

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Step 2 makes this skip every 4xx answer, once ApiError exists.
        retry: 2,
        refetchOnWindowFocus: false,
      },
      mutations: { retry: false },
    },
  })
}
