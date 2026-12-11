import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { API, db } from '@/test/backend'
import { renderApp } from '@/test/render'

const NEXT_KEY = 'authcore:google-next'
const SIGN_IN_URL = `${API}/api/v1/auth/oauth2/authorization/google`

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
