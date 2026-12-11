import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { addUser, db } from '@/test/backend'
import { renderApp } from '@/test/render'

describe('verify email', () => {
  it('verifies once, even in StrictMode, and removes the token from the address', async () => {
    addUser({ verified: false })
    db.verifyTokens.set('tok-1', 'jane@example.com')
    const view = renderApp('/verify-email?token=tok-1')
    expect(await screen.findByRole('heading', { name: 'Your email is verified' })).toBeInTheDocument()
    expect(db.calls.confirm).toBe(1)
    expect(db.users.get('jane@example.com')?.verified).toBe(true)
    expect(view.location()).toBe('/verify-email')
    await view.user.click(screen.getByRole('link', { name: 'Log in' }))
    expect(view.location()).toBe('/login')
  })

  it('explains an expired or used link and offers a new one', async () => {
    const view = renderApp('/verify-email?token=used')
    expect(
      await screen.findByRole('heading', { name: 'This link has expired or was already used' }),
    ).toBeInTheDocument()
    await view.user.click(screen.getByRole('link', { name: 'Send me a new link' }))
    expect(view.location()).toBe('/check-email')
  })

  it('explains a link without a token', async () => {
    renderApp('/verify-email')
    expect(await screen.findByRole('heading', { name: 'This link is incomplete' })).toBeInTheDocument()
    expect(db.calls.confirm).toBe(0)
  })
})

describe('check email', () => {
  it('asks for the email when it doesn’t know it, then shows the backend’s answer as it is', async () => {
    const view = renderApp('/check-email')
    await view.user.type(await screen.findByLabelText('Email'), 'jane@example.com')
    await view.user.click(screen.getByRole('button', { name: 'Send link' }))
    expect(await screen.findByText(/If an account with this email exists/)).toBeInTheDocument()
    expect(db.calls.resend).toBe(1)
    expect(screen.getByRole('button', { name: /Send again in \d+s/ })).toBeDisabled()
  })

  it('sends a new link to the email it was given, without waiting when none was just sent', async () => {
    const view = renderApp('/check-email', { email: 'jane@example.com' })
    await view.user.click(await screen.findByRole('button', { name: 'Send a new link' }))
    await waitFor(() => expect(db.calls.resend).toBe(1))
  })
})
