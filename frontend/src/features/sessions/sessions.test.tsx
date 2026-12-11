import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { db } from '@/test/backend'
import { renderLoggedIn } from '@/test/session'

describe('sessions', () => {
  it('lists the devices, this one first and marked', async () => {
    await renderLoggedIn('/account/sessions')
    const list = await screen.findByRole('list', { name: 'Your sessions' })
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Chrome on Windows')
    expect(items[0]).toHaveTextContent('This device')
    expect(items[0]).toHaveTextContent('203.0.113.4')
    expect(items[1]).toHaveTextContent('Safari on iPhone')
    expect(items[1]).toHaveTextContent('2 hours ago')
  })

  it('logs out another device and stays logged in', async () => {
    const view = await renderLoggedIn('/account/sessions')
    await view.user.click(await screen.findByRole('button', { name: 'Log out Safari on iPhone' }))
    const dialog = await screen.findByRole('alertdialog')
    await view.user.click(within(dialog).getByRole('button', { name: 'Log out' }))
    expect(await screen.findByText('Safari on iPhone was logged out.')).toBeInTheDocument()
    const list = screen.getByRole('list', { name: 'Your sessions' })
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(1))
    expect(view.location()).toBe('/account/sessions')
  })

  it('goes to login after ending this device’s session', async () => {
    const view = await renderLoggedIn('/account/sessions')
    await view.user.click(await screen.findByRole('button', { name: 'Log out Chrome on Windows' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('Log out of this device?')
    await view.user.click(within(dialog).getByRole('button', { name: 'Log out' }))
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
    expect(view.location()).toBe('/login')
  })

  it('gives focus back to the button that opened the dialog when it closes', async () => {
    const view = await renderLoggedIn('/account/sessions')
    const opener = await screen.findByRole('button', { name: 'Log out Safari on iPhone' })
    opener.focus()
    await view.user.keyboard('{Enter}')
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument()
    await view.user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    await waitFor(() => expect(opener).toHaveFocus())
  })

  it('logs out everywhere, this device included', async () => {
    const view = await renderLoggedIn('/account/sessions')
    await view.user.click(await screen.findByRole('button', { name: 'Log out everywhere' }))
    const dialog = await screen.findByRole('alertdialog')
    await view.user.click(within(dialog).getByRole('button', { name: 'Log out everywhere' }))
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
    expect(db.sessions).toEqual([])
  })
})
