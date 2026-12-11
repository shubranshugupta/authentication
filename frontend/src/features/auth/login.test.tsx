import { act, screen, waitFor } from '@testing-library/react'
import { http } from 'msw'
import { describe, expect, it } from 'vitest'
import { API, addUser, db, logInBrowser, problem, server } from '@/test/backend'
import { renderApp } from '@/test/render'

async function logIn(
  view: ReturnType<typeof renderApp>,
  email = 'jane@example.com',
  password = 'correct-horse-battery',
) {
  await view.user.type(await screen.findByLabelText('Email'), email)
  await view.user.type(screen.getByLabelText('Password'), password)
  await view.user.click(screen.getByRole('button', { name: 'Log in' }))
}

describe('login', () => {
  it('logs in and goes back to the page in ?next=', async () => {
    addUser()
    const view = renderApp('/login?next=%2Faccount%2Fsessions')
    await logIn(view)
    expect(await screen.findByRole('button', { name: 'Account menu for Jane Doe, JD' })).toBeInTheDocument()
    expect(view.location()).toBe('/account/sessions')
  })

  it('never follows a ?next= that leaves the app', async () => {
    addUser()
    const view = renderApp('/login?next=https%3A%2F%2Fevil.example')
    await logIn(view)
    await waitFor(() => expect(view.location()).toBe('/account'))
  })

  it('says the same thing for a wrong email and a wrong password', async () => {
    addUser()
    const view = renderApp('/login')
    await logIn(view, 'jane@example.com', 'wrong-password-123')
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is wrong.')
    await view.user.clear(screen.getByLabelText('Email'))
    await logIn(view, 'nobody@example.com', 'whatever-password')
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is wrong.')
  })

  it('offers a new verification link to an unverified account', async () => {
    addUser({ verified: false })
    const view = renderApp('/login')
    await logIn(view)
    expect(await screen.findByRole('alert')).toHaveTextContent('Verify your email first')
    await view.user.click(screen.getByRole('link', { name: 'Send a new link' }))
    expect(view.location()).toBe('/check-email')
    expect(screen.getByText('jane@example.com')).toBeInTheDocument()
  })

  it('checks the input before sending it', async () => {
    const view = renderApp('/login')
    await view.user.type(await screen.findByLabelText('Email'), 'not-an-email')
    await view.user.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument()
    expect(screen.getByText('Enter your password')).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
  })

  it('shows the backend’s field errors on their fields', async () => {
    server.use(
      http.post(`${API}/api/v1/auth/login`, () =>
        problem(400, 'INVALID_INPUT', { errors: { email: 'must be a well-formed email address' } }),
      ),
    )
    const view = renderApp('/login')
    await logIn(view)
    const message = await screen.findByText('must be a well-formed email address')
    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('must be a well-formed email address')
    expect(message).toBeInTheDocument()
  })

  it('says how long to wait after too many attempts', async () => {
    server.use(
      http.post(`${API}/api/v1/auth/login`, () => problem(429, 'TOO_MANY_REQUESTS', {}, { 'Retry-After': '40' })),
    )
    const view = renderApp('/login')
    await logIn(view)
    expect(await screen.findByRole('alert')).toHaveTextContent('Try again in 40 seconds.')
  })

  it('shows the trace id of a server error', async () => {
    server.use(http.post(`${API}/api/v1/auth/login`, () => problem(500, 'INTERNAL_ERROR', { traceId: '4bf92f35' })))
    const view = renderApp('/login')
    await logIn(view)
    expect(await screen.findByRole('alert')).toHaveTextContent('Error ID: 4bf92f35')
  })

  it('goes on to the two-factor step, keeping the challenge out of the URL', async () => {
    addUser({ twoFactor: true })
    const view = renderApp('/login?next=%2Faccount')
    await logIn(view)
    await waitFor(() => expect(view.router.state.location.pathname).toBe('/login/2fa'))
    expect(view.location()).toBe('/login/2fa?next=%2Faccount')
    expect(view.router.state.location.state).toEqual({ challenge: 'challenge-1', email: 'jane@example.com' })
  })

  it('sends a logged-in user from /login to the account', async () => {
    addUser()
    logInBrowser()
    const view = renderApp('/login')
    await waitFor(() => expect(view.location()).toBe('/account'))
  })
})

describe('session', () => {
  it('stays logged in across a reload, through the refresh cookie', async () => {
    addUser()
    logInBrowser()
    renderApp('/account/sessions')
    expect(await screen.findByRole('button', { name: 'Account menu for Jane Doe, JD' })).toBeInTheDocument()
    expect(db.calls.refresh).toBe(1) // StrictMode ran the effect twice: one request
  })

  it('sends an anonymous user to login, and remembers the page', async () => {
    const view = renderApp('/account/sessions')
    await waitFor(() => expect(view.location()).toBe('/login?next=%2Faccount%2Fsessions'))
  })

  it('logs out', async () => {
    addUser()
    logInBrowser()
    const view = renderApp('/account')
    await view.user.click(await screen.findByRole('button', { name: 'Account menu for Jane Doe, JD' }))
    await view.user.click(await screen.findByRole('menuitem', { name: 'Log out' }))
    await waitFor(() => expect(view.location()).toBe('/login'))
    expect(db.calls.logout).toBe(1)
    expect(db.cookieSession).toBeNull()
  })

  it('logs out when another tab logs out', async () => {
    addUser()
    logInBrowser()
    const view = renderApp('/account/sessions')
    await screen.findByRole('button', { name: 'Account menu for Jane Doe, JD' })

    const otherTab = new BroadcastChannel('auth')
    act(() => otherTab.postMessage({ type: 'logout' }))
    otherTab.close()

    await waitFor(() => expect(view.location()).toBe('/login?next=%2Faccount%2Fsessions'))
  })

  it('goes to login when the session ended elsewhere', async () => {
    addUser()
    logInBrowser()
    const view = renderApp('/account')
    await screen.findByRole('button', { name: 'Account menu for Jane Doe, JD' })

    // Ended on another device: the access token stops working, and so does the cookie.
    db.cookieSession = null
    await act(() => view.router.navigate('/account/sessions'))
    const { api } = await import('@/lib/api/client')
    await act(() => api('/api/v1/users/me').catch(() => {}))

    await waitFor(() => expect(view.router.state.location.pathname).toBe('/login'))
    expect(await screen.findByText('Your session has ended. Please log in again.')).toBeInTheDocument()
  })
})
