import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { addUser, logInBrowser } from '@/test/backend'
import { renderApp } from '@/test/render'

describe('router', () => {
  it('shows a 404 page for an unknown path', async () => {
    renderApp('/no-such-page')
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
  })

  it('shows the auth layout with its theme switch on /login', async () => {
    renderApp('/login')
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Theme:/ })).toBeInTheDocument()
  })

  it('shows the account navigation and marks the current page', async () => {
    addUser()
    logInBrowser()
    renderApp('/account/sessions')
    expect(await screen.findByRole('navigation', { name: 'Account' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sessions' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Profile' })).not.toHaveAttribute('aria-current')
  })
})
