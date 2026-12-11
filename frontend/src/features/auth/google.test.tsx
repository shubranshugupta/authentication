import { screen, waitFor, within } from '@testing-library/react'
import { http } from 'msw'
import { describe, expect, it } from 'vitest'
import { API, APP_CODE, addUser, db, enableTwoFactorFor, logInBrowser, problem, server } from '@/test/backend'
import { renderApp } from '@/test/render'

const NEXT_KEY = 'authcore:google-next'
const SIGN_IN_URL = `${API}/api/v1/auth/oauth2/authorization/google`

/** A Google code for Jane, as the backend puts in the redirect back. */
function googleCode(overrides: Parameters<typeof addUser>[0] = {}) {
  addUser(overrides)
  db.googleCodes.set('google-code', 'jane@example.com')
  return 'google-code'
}

describe('Continue with Google', () => {
  it('shows only when the backend has Google sign-in on', async () => {
    renderApp('/login')
    await screen.findByLabelText('Email')
    await waitFor(() => expect(db.calls.refresh).toBeGreaterThan(0))
    expect(screen.queryByRole('link', { name: 'Continue with Google' })).not.toBeInTheDocument()
  })

  it('links to the backend, and keeps ?next= for the way back', async () => {
    db.google = true
    const view = renderApp('/login?next=%2Faccount%2Fsessions')
    const link = await screen.findByRole('link', { name: 'Continue with Google' })
    expect(link).toHaveAttribute('href', SIGN_IN_URL)
    link.addEventListener('click', (event) => event.preventDefault()) // jsdom can't leave the page
    await view.user.click(link)
    expect(sessionStorage.getItem(NEXT_KEY)).toBe('/account/sessions')
  })

  it('never keeps a ?next= that leaves the app', async () => {
    db.google = true
    sessionStorage.setItem(NEXT_KEY, '/account/email')
    const view = renderApp('/login?next=https%3A%2F%2Fevil.example')
    const link = await screen.findByRole('link', { name: 'Continue with Google' })
    link.addEventListener('click', (event) => event.preventDefault())
    await view.user.click(link)
    expect(sessionStorage.getItem(NEXT_KEY)).toBeNull()
  })

  it('is on the register page too', async () => {
    db.google = true
    renderApp('/register')
    expect(await screen.findByRole('link', { name: 'Continue with Google' })).toHaveAttribute('href', SIGN_IN_URL)
  })
})

describe('/login/google', () => {
  it('exchanges the code once, clears it from the URL, and goes on to the saved page', async () => {
    const code = googleCode()
    sessionStorage.setItem(NEXT_KEY, '/account/sessions')
    const view = renderApp(`/login/google#code=${code}`)
    expect(await screen.findByRole('button', { name: 'Account menu for Jane Doe, JD' })).toBeInTheDocument()
    expect(view.location()).toBe('/account/sessions')
    expect(view.router.state.location.hash).toBe('')
    expect(db.calls.exchange).toBe(1) // StrictMode runs the effect twice
    expect(sessionStorage.getItem(NEXT_KEY)).toBeNull()
  })

  it('goes to the account without a saved page', async () => {
    const view = renderApp(`/login/google#code=${googleCode()}`)
    await screen.findByRole('button', { name: 'Account menu for Jane Doe, JD' })
    expect(view.location()).toBe('/account')
  })

  it('goes on to the two-factor step, as a password login does', async () => {
    const code = googleCode({ twoFactor: true })
    enableTwoFactorFor()
    sessionStorage.setItem(NEXT_KEY, '/account/security')
    const view = renderApp(`/login/google#code=${code}`)
    await waitFor(() => expect(view.location()).toBe('/login/2fa?next=%2Faccount%2Fsecurity'))
    expect(view.router.state.location.state).toEqual({ challenge: 'challenge-1' })
    await view.user.type(await screen.findByLabelText('Code from your app'), APP_CODE)
    await screen.findByRole('button', { name: 'Account menu for Jane Doe, JD' })
    expect(view.location()).toBe('/account/security')
  })

  it('says a used or expired code should start over', async () => {
    const view = renderApp('/login/google#code=already-used')
    expect(await screen.findByText('The sign-in took too long, or was used already. Try again.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Try Google again' })).toHaveAttribute('href', SIGN_IN_URL)
    expect(view.router.state.location.hash).toBe('')
  })

  it('says how long to wait after too many attempts', async () => {
    server.use(
      http.post(`${API}/api/v1/auth/oauth2/exchange`, () =>
        problem(429, 'TOO_MANY_REQUESTS', {}, { 'Retry-After': '120' }),
      ),
    )
    renderApp('/login/google#code=whatever')
    expect(await screen.findByText('Too many attempts. Try again in 2 minutes.')).toBeInTheDocument()
  })

  it.each([
    ['GOOGLE_SIGN_IN_FAILED', 'The Google sign-in didn’t finish', true],
    ['EMAIL_NOT_VERIFIED', 'Google didn’t confirm your email', true],
    ['OTHER_GOOGLE_ACCOUNT', 'A different Google account is linked', true],
    ['EMAIL_UNAVAILABLE', 'This email can’t be used yet', false],
    ['ACCOUNT_LOCKED', 'This account is locked', false],
    ['SOMETHING_NEW', 'We couldn’t sign you in with Google', true],
  ])('explains #error=%s', async (reason, title, offersGoogle) => {
    sessionStorage.setItem(NEXT_KEY, '/account/email')
    const view = renderApp(`/login/google#error=${reason}`)
    const card = within((await screen.findByText(title)).closest<HTMLElement>('[data-slot="card"]')!)
    expect(card.queryByRole('link', { name: 'Try Google again' }) !== null).toBe(offersGoogle)
    // The password login keeps the page to go back to.
    expect(card.getByRole('link', { name: 'Log in with a password' })).toHaveAttribute(
      'href',
      '/login?next=%2Faccount%2Femail',
    )
    await waitFor(() => expect(view.router.state.location.hash).toBe(''))
    expect(db.calls.exchange).toBe(0)
  })

  it('sends a visit with nothing in the fragment to /login', async () => {
    const view = renderApp('/login/google')
    await waitFor(() => expect(view.location()).toBe('/login'))
  })

  it('leaves a logged-in browser logged in, without using the code', async () => {
    addUser()
    logInBrowser()
    db.googleCodes.set('google-code', 'jane@example.com')
    const view = renderApp('/login/google#code=google-code')
    await screen.findByRole('button', { name: 'Account menu for Jane Doe, JD' })
    expect(view.location()).toBe('/account')
    expect(db.calls.exchange).toBe(0)
  })
})
