import { fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { db } from '@/test/backend'
import { renderApp } from '@/test/render'
import { renderLoggedIn } from '@/test/session'
import { appName, appSlug, applyBranding, logoUrl } from './config'

afterEach(() => {
  delete window.AUTHCORE_CONFIG
  document.head.querySelectorAll('link[rel="icon"]').forEach((link) => link.remove())
})

describe('the company’s name and logo', () => {
  it('are AuthCore’s without settings', async () => {
    renderApp('/login')
    expect(await screen.findByRole('link', { name: 'AuthCore' })).toBeInTheDocument()
    expect(document.title).toBe('Log in · AuthCore')
    expect(appSlug()).toBe('authcore')
    expect(logoUrl()).toBeNull()
  })

  it('come from /config.js', async () => {
    window.AUTHCORE_CONFIG = { appName: ' Acme Labs ', logoUrl: 'https://cdn.acme.test/logo.png' }
    renderApp('/login')
    const home = await screen.findByRole('link', { name: 'Acme Labs' })
    expect(home.querySelector('img')).toHaveAttribute('src', 'https://cdn.acme.test/logo.png')
    expect(document.title).toBe('Log in · Acme Labs')
    expect(appSlug()).toBe('acme-labs')
  })

  it('fall back to the shield when the logo doesn’t load', async () => {
    window.AUTHCORE_CONFIG = { appName: 'Acme', logoUrl: 'https://cdn.acme.test/missing.png' }
    renderApp('/login')
    const home = await screen.findByRole('link', { name: 'Acme' })
    fireEvent.error(home.querySelector('img')!)
    expect(home.querySelector('img')).toBeNull()
    expect(home.querySelector('svg')).toBeInTheDocument()
  })

  it('treat empty values as unset', () => {
    window.AUTHCORE_CONFIG = { appName: '  ', logoUrl: '' }
    expect(appName()).toBe('AuthCore')
    expect(logoUrl()).toBeNull()
  })

  it('make the logo the tab’s icon', () => {
    document.head.insertAdjacentHTML('beforeend', '<link rel="icon" type="image/svg+xml" href="/favicon.svg">')
    applyBranding()
    expect(document.querySelector('link[rel="icon"]')).toHaveAttribute('href', '/favicon.svg')

    window.AUTHCORE_CONFIG = { logoUrl: 'https://cdn.acme.test/logo.png' }
    applyBranding()
    const icon = document.querySelector('link[rel="icon"]')!
    expect(icon).toHaveAttribute('href', 'https://cdn.acme.test/logo.png')
    expect(icon).not.toHaveAttribute('type')
  })

  it('are in the pages that name the app', async () => {
    window.AUTHCORE_CONFIG = { appName: 'Acme' }
    await renderLoggedIn('/account')
    expect(await screen.findByText('Your name, as Acme shows it.')).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent('AuthCore')
  })
})

describe('the lifetimes the pages mention', () => {
  it('come from the backend’s settings', async () => {
    db.lifetimes = { ...db.lifetimes, sessionIdle: 'P2D', sessionMax: 'PT72H' }
    await renderLoggedIn('/account/sessions')
    expect(
      await screen.findByText('A session ends after 2 days without use, or 3 days after logging in.'),
    ).toBeInTheDocument()
  })

  it('fall back to the defaults for a value that isn’t a duration', async () => {
    db.lifetimes = { ...db.lifetimes, sessionIdle: 'not a duration' }
    await renderLoggedIn('/account/sessions')
    expect(
      await screen.findByText('A session ends after 7 days without use, or 30 days after logging in.'),
    ).toBeInTheDocument()
  })

  it('say how long the verification link works', async () => {
    db.lifetimes = { ...db.lifetimes, verificationLink: 'PT48H' }
    renderApp('/check-email', { email: 'jane@example.com', justSent: true })
    expect(await screen.findByText(/It works for 2 days\./)).toBeInTheDocument()
  })
})
