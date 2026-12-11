import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { RouterProvider, createMemoryRouter } from 'react-router'
import { Providers } from '@/app/providers'
import { routes } from '@/app/router'

/**
 * Renders the whole app at a path, with the real providers and routes, in StrictMode as
 * in development (so effects run twice, and one-time actions must be guarded).
 */
export function renderApp(path = '/', state?: unknown) {
  const router = createMemoryRouter(routes, {
    initialEntries: [
      { pathname: path.split('?')[0], search: path.includes('?') ? `?${path.split('?')[1]}` : '', state },
    ],
  })
  const user = userEvent.setup()
  const view = render(
    <StrictMode>
      <Providers>
        <RouterProvider router={router} />
      </Providers>
    </StrictMode>,
  )
  const location = () => router.state.location.pathname + router.state.location.search
  return { user, router, location, ...view }
}
