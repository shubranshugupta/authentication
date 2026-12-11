import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { db } from '@/test/backend'
import { renderApp } from '@/test/render'
import { renderLoggedIn } from '@/test/session'

describe('profile', () => {
  it('saves the name, and removes an emptied last name', async () => {
    const view = await renderLoggedIn('/account')
    const first = await screen.findByLabelText('First name')
    expect(first).toHaveValue('Jane')
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()

    await view.user.clear(first)
    await view.user.type(first, 'Janet')
    await view.user.clear(screen.getByLabelText(/Last name/))
    await view.user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Profile saved.')).toBeInTheDocument()
    expect(db.users.get('jane@example.com')).toMatchObject({ firstName: 'Janet', lastName: null })
    expect(await screen.findByRole('button', { name: 'Account menu for Janet, J' })).toBeInTheDocument()
  })
})

describe('change password', () => {
  it('changes it, keeps this device logged in, and logs the others out', async () => {
    const view = await renderLoggedIn('/account/security')
    await view.user.type(await screen.findByLabelText('Current password'), 'correct-horse-battery')
    await view.user.type(screen.getByLabelText('New password', { exact: true }), 'a-brand-new-password')
    await view.user.type(screen.getByLabelText('Confirm new password'), 'a-brand-new-password')
    await view.user.click(screen.getByRole('button', { name: 'Change password' }))

    expect(await screen.findByText(/Password changed/)).toBeInTheDocument()
    expect(db.users.get('jane@example.com')?.password).toBe('a-brand-new-password')
    expect(db.sessions.map((s) => s.id)).toEqual([1])

    // Still logged in: the next request uses the new access token, without a refresh.
    const refreshes = db.calls.refresh
    await view.user.click(screen.getByRole('link', { name: 'Sessions' }))
    expect(await screen.findByText('Chrome on Windows')).toBeInTheDocument()
    expect(db.calls.refresh).toBe(refreshes)
    expect(view.location()).toBe('/account/sessions')
  })

  it('puts a wrong current password on its field', async () => {
    const view = await renderLoggedIn('/account/security')
    await view.user.type(await screen.findByLabelText('Current password'), 'not-my-password')
    await view.user.type(screen.getByLabelText('New password', { exact: true }), 'a-brand-new-password')
    await view.user.type(screen.getByLabelText('Confirm new password'), 'a-brand-new-password')
    await view.user.click(screen.getByRole('button', { name: 'Change password' }))
    expect(await screen.findByText('This isn’t your current password.')).toBeInTheDocument()
    expect(screen.getByLabelText('Current password')).toHaveAttribute('aria-invalid', 'true')
  })

  it('checks that the new password was typed the same twice', async () => {
    const view = await renderLoggedIn('/account/security')
    await view.user.type(await screen.findByLabelText('Current password'), 'correct-horse-battery')
    await view.user.type(screen.getByLabelText('New password', { exact: true }), 'a-brand-new-password')
    await view.user.type(screen.getByLabelText('Confirm new password'), 'a-brand-new-passwore')
    await view.user.click(screen.getByRole('button', { name: 'Change password' }))
    expect(await screen.findByText('The passwords don’t match')).toBeInTheDocument()
  })

  it('asks an account without a password to set one first', async () => {
    await renderLoggedIn('/account/security', { hasPassword: false })
    expect(await screen.findByText('Set a password first')).toBeInTheDocument()
    expect(screen.queryByLabelText('Current password')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Set a password' })).toHaveAttribute('href', '/forgot-password')
  })
})

describe('change email', () => {
  it('sends a code to the new address, and changes the email once it is typed', async () => {
    const view = await renderLoggedIn('/account/email')
    await view.user.type(await screen.findByLabelText('New email'), 'jane@new.example')
    await view.user.type(screen.getByLabelText('Current password'), 'correct-horse-battery')
    await view.user.click(screen.getByRole('button', { name: 'Send code' }))

    expect(await screen.findByText('jane@new.example')).toBeInTheDocument()
    await view.user.click(screen.getByLabelText('Code from the email'))
    await view.user.keyboard('87654321') // sent as soon as it's complete

    expect(await screen.findByText(/Email changed/)).toBeInTheDocument()
    expect(db.users.has('jane@new.example')).toBe(true)
    expect(await screen.findByText('jane@new.example')).toBeInTheDocument()
  })

  it('explains why a change is refused', async () => {
    const view = await renderLoggedIn('/account/email')
    await view.user.type(await screen.findByLabelText('New email'), 'jane@example.com')
    await view.user.type(screen.getByLabelText('Current password'), 'correct-horse-battery')
    await view.user.click(screen.getByRole('button', { name: 'Send code' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('This is already your email.')
  })

  it('puts a taken address on the email field', async () => {
    const view = await renderLoggedIn('/account/email')
    db.users.set('taken@example.com', { ...db.users.get('jane@example.com')!, email: 'taken@example.com' })
    await view.user.type(await screen.findByLabelText('New email'), 'taken@example.com')
    await view.user.type(screen.getByLabelText('Current password'), 'correct-horse-battery')
    await view.user.click(screen.getByRole('button', { name: 'Send code' }))
    expect(await screen.findByText('Another account uses this email.')).toBeInTheDocument()
  })

  it('puts a wrong code on the code field', async () => {
    const view = await renderLoggedIn('/account/email')
    await view.user.type(await screen.findByLabelText('New email'), 'jane@new.example')
    await view.user.type(screen.getByLabelText('Current password'), 'correct-horse-battery')
    await view.user.click(screen.getByRole('button', { name: 'Send code' }))
    await view.user.click(await screen.findByLabelText('Code from the email'))
    await view.user.keyboard('00000000')
    expect(await screen.findByText(/This code is wrong or has expired/)).toBeInTheDocument()
  })
})

describe('undo an email change', () => {
  it('changes the email back with a new password, and removes the token from the address', async () => {
    const view = await renderLoggedIn('/account')
    db.undoTokens.set('undo-1', { oldEmail: 'jane@example.com', currentEmail: 'jane@example.com' })
    await view.router.navigate('/undo-email-change?token=undo-1')
    await waitFor(() => expect(view.location()).toBe('/undo-email-change'))

    await view.user.type(screen.getByLabelText('New password', { exact: true }), 'taking-it-back-now')
    await view.user.type(screen.getByLabelText('Confirm new password'), 'taking-it-back-now')
    await view.user.click(screen.getByRole('button', { name: 'Change my email back' }))

    expect(await screen.findByRole('heading', { name: 'Your email was changed back' })).toBeInTheDocument()
    expect(db.users.get('jane@example.com')?.password).toBe('taking-it-back-now')
    // Every device was logged out, this one too.
    await view.user.click(screen.getByRole('link', { name: 'Log in' }))
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
  })

  it('explains an expired or used link', async () => {
    const view = renderApp('/undo-email-change?token=old')
    await view.user.type(await screen.findByLabelText('New password', { exact: true }), 'taking-it-back-now')
    await view.user.type(screen.getByLabelText('Confirm new password'), 'taking-it-back-now')
    await view.user.click(screen.getByRole('button', { name: 'Change my email back' }))
    expect(
      await screen.findByRole('heading', { name: 'This link has expired or was already used' }),
    ).toBeInTheDocument()
  })
})

describe('delete account', () => {
  it('emails a code, then deletes the account with the code and the password', async () => {
    const view = await renderLoggedIn('/account/delete')
    await view.user.click(await screen.findByRole('button', { name: 'Delete my account' }))
    const dialog = await screen.findByRole('alertdialog')
    await view.user.click(within(dialog).getByLabelText('Code from the email'))
    await view.user.keyboard('11112222')
    await view.user.type(within(dialog).getByLabelText('Password'), 'correct-horse-battery')
    await view.user.click(within(dialog).getByRole('button', { name: 'Delete account' }))

    expect(await screen.findByRole('heading', { name: 'Your account was deleted' })).toBeInTheDocument()
    expect(view.location()).toBe('/goodbye')
    expect(db.users.has('jane@example.com')).toBe(false)
  })

  it('shows the backend’s message for a wrong code or password, and keeps the dialog open', async () => {
    const view = await renderLoggedIn('/account/delete')
    await view.user.click(await screen.findByRole('button', { name: 'Delete my account' }))
    const dialog = await screen.findByRole('alertdialog')
    await view.user.click(within(dialog).getByLabelText('Code from the email'))
    await view.user.keyboard('11112222')
    await view.user.type(within(dialog).getByLabelText('Password'), 'wrong-password-xyz')
    await view.user.click(within(dialog).getByRole('button', { name: 'Delete account' }))
    expect(
      await within(dialog).findByText('The code or the password is wrong, or the code has expired.'),
    ).toBeInTheDocument()
    expect(db.users.has('jane@example.com')).toBe(true)
  })

  it('opens the dialog anyway when a code was sent less than a minute ago', async () => {
    const view = await renderLoggedIn('/account/delete')
    db.deletionCode = '11112222'
    await view.user.click(await screen.findByRole('button', { name: 'Delete my account' }))
    expect(await screen.findByText('A code was sent less than a minute ago. Use that one.')).toBeInTheDocument()
  })
})
