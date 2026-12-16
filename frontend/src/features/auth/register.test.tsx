import { act, fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TURNSTILE_SCRIPT, type TurnstileApi } from '@/components/form/Turnstile'
import { CAPTCHA_TOKEN, addUser, db } from '@/test/backend'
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

describe('register, with the CAPTCHA on', () => {
  /** Stands in for Cloudflare's script: pass() is the visitor passing the check. */
  function fakeTurnstile() {
    let options: Parameters<TurnstileApi['render']>[1] | undefined
    const api = {
      render: vi.fn<TurnstileApi['render']>((_, given) => {
        options = given
        return 'widget-1'
      }),
      reset: vi.fn<TurnstileApi['reset']>(),
      remove: vi.fn<TurnstileApi['remove']>(),
    }
    window.turnstile = api
    return {
      api,
      options: () => options!,
      pass: (token = CAPTCHA_TOKEN) => act(() => options!.callback!(token)),
      expire: () => act(() => options!['expired-callback']!()),
    }
  }

  afterEach(() => {
    delete window.turnstile
    document.querySelectorAll(`script[src="${TURNSTILE_SCRIPT}"]`).forEach((script) => script.remove())
  })

  it('creates the account once the visitor passed the check', async () => {
    db.captchaSiteKey = 'site-key-1'
    const turnstile = fakeTurnstile()
    const view = renderApp('/register')
    await fillIn(view)
    const button = screen.getByRole('button', { name: 'Create account' })
    expect(button).toBeDisabled()
    expect(turnstile.options()).toMatchObject({ sitekey: 'site-key-1', action: 'register', theme: 'light' })

    turnstile.pass()
    expect(button).toBeEnabled()
    turnstile.expire()
    expect(button).toBeDisabled()
    turnstile.pass()
    await view.user.click(button)
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument()
    expect(db.users.has('jane@example.com')).toBe(true)
  })

  it('asks to do the check again when the backend refuses the token', async () => {
    db.captchaSiteKey = 'site-key-1'
    const turnstile = fakeTurnstile()
    const view = renderApp('/register')
    await fillIn(view)
    turnstile.pass('a-used-token')
    await view.user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The check that you’re a person didn’t pass.')
    expect(turnstile.api.reset).toHaveBeenCalledWith('widget-1')
    expect(screen.getByRole('button', { name: 'Create account' })).toBeDisabled()
    expect(db.users.size).toBe(0)
  })

  it('says so when Cloudflare’s script can’t load', async () => {
    db.captchaSiteKey = 'site-key-1'
    const view = renderApp('/register')
    await fillIn(view)
    const script = document.querySelector(`script[src="${TURNSTILE_SCRIPT}"]`)!
    fireEvent.error(script)
    expect(await screen.findByRole('alert')).toHaveTextContent('couldn’t load')
    expect(screen.getByRole('button', { name: 'Create account' })).toBeDisabled()
  })

  it('uses the compact widget when the form is too narrow for the full one', async () => {
    db.captchaSiteKey = 'site-key-1'
    const turnstile = fakeTurnstile()
    // jsdom lays nothing out: every width is 0, as on the narrowest phone.
    renderApp('/register')
    await vi.waitFor(() => expect(turnstile.api.render).toHaveBeenCalled())
    expect(turnstile.options()).toMatchObject({ size: 'compact' })
  })

  it('uses the full-width widget when there is room', async () => {
    db.captchaSiteKey = 'site-key-1'
    const turnstile = fakeTurnstile()
    const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(350)
    renderApp('/register')
    await vi.waitFor(() => expect(turnstile.api.render).toHaveBeenCalled())
    expect(turnstile.options()).toMatchObject({ size: 'flexible' })
    width.mockRestore()
  })

  it('shows no check while the CAPTCHA is off', async () => {
    const turnstile = fakeTurnstile()
    const view = renderApp('/register')
    await fillIn(view)
    expect(screen.getByRole('button', { name: 'Create account' })).toBeEnabled()
    expect(turnstile.api.render).not.toHaveBeenCalled()
  })
})
