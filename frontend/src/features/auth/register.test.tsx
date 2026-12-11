import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { addUser, db } from '@/test/backend'
import { renderApp } from '@/test/render'

async function fillIn(view: ReturnType<typeof renderApp>, password = 'correct-horse-battery') {
  await view.user.type(await screen.findByLabelText('First name'), 'Jane')
  await view.user.type(screen.getByLabelText('Email'), 'jane@example.com')
  await view.user.type(screen.getByLabelText('Password'), password)
}

describe('register', () => {
  it('creates the account and asks to check the email', async () => {
    const view = renderApp('/register')
    await fillIn(view)
    await view.user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument()
    expect(view.location()).toBe('/check-email')
    expect(screen.getByText('jane@example.com')).toBeInTheDocument()
    expect(db.users.get('jane@example.com')).toMatchObject({ firstName: 'Jane', lastName: null, verified: false })
    // An email was just sent: resending waits a minute, like the backend.
    expect(screen.getByRole('button', { name: /Send again in \d+s/ })).toBeDisabled()
  })

  it('puts an existing email’s error on the email field', async () => {
    addUser()
    const view = renderApp('/register')
    await fillIn(view)
    await view.user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText('An account with this email already exists.')).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
    // Only on the field, not repeated in an alert above the form.
    expect(screen.getAllByText('An account with this email already exists.')).toHaveLength(1)
  })

  it('shows the password rule while typing', async () => {
    const view = renderApp('/register')
    const password = await screen.findByLabelText('Password')
    expect(password).toHaveAccessibleDescription('12 characters minimum')
    await view.user.type(password, 'a'.repeat(73))
    expect(password).toHaveAccessibleDescription('Too long: at most 72 bytes')
  })

  it('shows and hides the password', async () => {
    const view = renderApp('/register')
    const password = await screen.findByLabelText('Password')
    expect(password).toHaveAttribute('type', 'password')
    await view.user.click(screen.getByRole('button', { name: 'Show password' }))
    expect(password).toHaveAttribute('type', 'text')
    await view.user.click(screen.getByRole('button', { name: 'Hide password' }))
    expect(password).toHaveAttribute('type', 'password')
  })
})
