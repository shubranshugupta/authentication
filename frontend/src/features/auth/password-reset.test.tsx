import { screen, waitFor } from '@testing-library/react'
import { http } from 'msw'
import { describe, expect, it } from 'vitest'
import { API, addUser, db, problem, server } from '@/test/backend'
import { renderApp } from '@/test/render'

const NEW_PASSWORD = 'a-brand-new-password'

async function requestCode(view: ReturnType<typeof renderApp>) {
  await view.user.type(await screen.findByLabelText('Email'), 'jane@example.com')
  await view.user.click(screen.getByRole('button', { name: 'Send code' }))
  await screen.findByRole('heading', { name: 'Choose a new password' })
}

async function enterCodeAndPassword(view: ReturnType<typeof renderApp>, code: string) {
  await view.user.click(await screen.findByLabelText('Code from the email'))
  await view.user.paste(code)
  await view.user.type(screen.getByLabelText('New password', { exact: true }), NEW_PASSWORD)
  await view.user.click(screen.getByRole('button', { name: 'Reset password' }))
}

describe('password reset', () => {
  it('goes from login to the reset form, carrying the typed email', async () => {
    const view = renderApp('/login')
    await view.user.type(await screen.findByLabelText('Email'), 'jane@example.com')
    await view.user.click(screen.getByRole('link', { name: 'Forgot password?' }))
    expect(await screen.findByLabelText('Email')).toHaveValue('jane@example.com')
  })

  it('resets the password with the emailed code, then asks to log in', async () => {
    addUser()
    const view = renderApp('/forgot-password')
    await requestCode(view)
    db.cookieSession = 'jane@example.com' // meanwhile logged in on another device

    // The backend's answer, shown as it is, and the email carried over.
    expect(screen.getByText(/If an account with this email exists/)).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveValue('jane@example.com')

    await enterCodeAndPassword(view, '1234 5678') // a paste with a space keeps the digits
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
    expect(view.location()).toBe('/login')
    expect(screen.getByLabelText('Email')).toHaveValue('jane@example.com')
    expect(await screen.findByText(/Your password was reset/)).toBeInTheDocument()
    expect(db.users.get('jane@example.com')?.password).toBe(NEW_PASSWORD)
    expect(db.cookieSession).toBeNull() // every session ended
  })

  it('moves on to the password once the code is complete', async () => {
    const view = renderApp('/reset-password', { email: 'jane@example.com' })
    await view.user.click(await screen.findByLabelText('Code from the email'))
    await view.user.keyboard('12345678')
    await waitFor(() => expect(screen.getByLabelText('New password', { exact: true })).toHaveFocus())
  })

  it('puts a wrong code’s error on the code field', async () => {
    addUser()
    const view = renderApp('/forgot-password')
    await requestCode(view)
    await enterCodeAndPassword(view, '00000000')
    expect(await screen.findByText(/This code is wrong or has expired/)).toBeInTheDocument()
    expect(screen.getByLabelText('Code from the email')).toHaveAttribute('aria-invalid', 'true')
    expect(db.users.get('jane@example.com')?.password).not.toBe(NEW_PASSWORD)
  })

  it('checks the code and the password before sending', async () => {
    const view = renderApp('/reset-password', { email: 'jane@example.com' })
    await view.user.click(await screen.findByRole('button', { name: 'Reset password' }))
    expect(await screen.findByText('Enter the 8 digits from the email')).toBeInTheDocument()
    expect(screen.getByText('At least 12 characters')).toBeInTheDocument()
    expect(db.calls.resetConfirm).toBe(0)
  })

  it('says how long to wait after too many attempts', async () => {
    server.use(
      http.post(`${API}/api/v1/auth/password-reset/confirm`, () =>
        problem(429, 'TOO_MANY_REQUESTS', {}, { 'Retry-After': '42' }),
      ),
    )
    const view = renderApp('/reset-password', { email: 'jane@example.com' })
    await enterCodeAndPassword(view, '12345678')
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many attempts. Try again in 42 seconds.')
  })

  it('sends a new code, then waits a minute before the next', async () => {
    addUser()
    const view = renderApp('/reset-password', { email: 'jane@example.com' })
    await view.user.click(await screen.findByRole('button', { name: 'Send a new code' }))
    expect(await screen.findByRole('button', { name: /New code in \d+s/ })).toBeDisabled()
    expect(db.calls.resetRequest).toBe(1)
  })

  it('waits a minute right after the first code was sent', async () => {
    addUser()
    const view = renderApp('/forgot-password')
    await requestCode(view)
    expect(screen.getByRole('button', { name: /New code in \d+s/ })).toBeDisabled()
  })
})
