import { screen, waitFor } from '@testing-library/react'
import { http } from 'msw'
import { describe, expect, it } from 'vitest'
import { API, APP_CODE, RECOVERY_CODES, addUser, db, enableTwoFactorFor, problem, server } from '@/test/backend'
import { renderApp } from '@/test/render'

/** The 2FA step, as the login page leaves it: the challenge in router state. */
function renderStep(next = '') {
  addUser()
  enableTwoFactorFor()
  return renderApp(`/login/2fa${next}`, { challenge: 'challenge-1', email: 'jane@example.com' })
}

const codeBox = () => screen.findByLabelText('Code from your app')

describe('two-factor login step', () => {
  it('logs in as soon as the 6th digit is typed, and goes on to ?next=', async () => {
    const view = renderStep('?next=%2Faccount%2Fsessions')
    await waitFor(async () => expect(await codeBox()).toHaveFocus())
    await view.user.keyboard(APP_CODE)
    expect(await screen.findByRole('button', { name: 'Account menu for Jane Doe, JD' })).toBeInTheDocument()
    expect(view.location()).toBe('/account/sessions')
  })

  it('clears a wrong code and says what to check', async () => {
    const view = renderStep()
    await view.user.type(await codeBox(), '654321')
    expect(await screen.findByRole('alert')).toHaveTextContent('That code is wrong.')
    expect(await codeBox()).toHaveValue('')
    expect(view.location()).toBe('/login/2fa')
  })

  it('takes a recovery code, typed any way, only once', async () => {
    const view = renderStep()
    await view.user.click(await screen.findByRole('button', { name: /Use a recovery code/ }))
    const [code] = RECOVERY_CODES
    // Upper case and spaces: the backend ignores both, so the form does too.
    await view.user.type(screen.getByLabelText('Recovery code'), ` ${code!.toUpperCase().replace('-', ' ')} `)
    await view.user.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByRole('button', { name: 'Account menu for Jane Doe, JD' })).toBeInTheDocument()
    expect(await screen.findByText(/You logged in with a recovery code/)).toBeInTheDocument()
    expect(db.totp.recoveryCodes).not.toContain(code)
  })

  it('checks the shape of a recovery code before sending it', async () => {
    const view = renderStep()
    await view.user.click(await screen.findByRole('button', { name: /Use a recovery code/ }))
    await view.user.type(screen.getByLabelText('Recovery code'), '123456')
    await view.user.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByText('A recovery code looks like abcde-23456')).toBeInTheDocument()
  })

  it('says a used recovery code is wrong', async () => {
    const view = renderStep()
    db.totp.recoveryCodes = []
    await view.user.click(await screen.findByRole('button', { name: /Use a recovery code/ }))
    await view.user.type(screen.getByLabelText('Recovery code'), RECOVERY_CODES[0]!)
    await view.user.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('That recovery code is wrong, or was used already.')
  })

  it('sends an expired login back to the password step, with the email filled in', async () => {
    const view = renderStep('?next=%2Faccount')
    db.challengeExpired = true
    await view.user.type(await codeBox(), APP_CODE)
    await waitFor(() => expect(view.location()).toBe('/login?next=%2Faccount'))
    expect(await screen.findByLabelText('Email')).toHaveValue('jane@example.com')
    expect(screen.getByText(/The login took too long/)).toBeInTheDocument()
  })

  it('says how long to wait after too many wrong codes', async () => {
    server.use(
      http.post(`${API}/api/v1/auth/login/2fa`, () => problem(429, 'TOO_MANY_REQUESTS', {}, { 'Retry-After': '900' })),
    )
    const view = renderStep()
    await view.user.type(await codeBox(), APP_CODE)
    expect(await screen.findByRole('alert')).toHaveTextContent('Try again in 15 minutes.')
  })

  it('sends a visit without a challenge to /login', async () => {
    const view = renderApp('/login/2fa?next=%2Faccount')
    await waitFor(() => expect(view.location()).toBe('/login?next=%2Faccount'))
  })

  it('goes from the password to the code to the account', async () => {
    addUser({ twoFactor: true })
    enableTwoFactorFor()
    const view = renderApp('/login')
    await view.user.type(await screen.findByLabelText('Email'), 'jane@example.com')
    await view.user.type(screen.getByLabelText('Password'), 'correct-horse-battery')
    await view.user.click(screen.getByRole('button', { name: 'Log in' }))
    await view.user.type(await codeBox(), APP_CODE)
    expect(await screen.findByRole('button', { name: 'Account menu for Jane Doe, JD' })).toBeInTheDocument()
    expect(view.location()).toBe('/account')
  })
})
