import { screen, waitFor, within } from '@testing-library/react'
import { http } from 'msw'
import { describe, expect, it } from 'vitest'
import { API, addUser, db, problem, publicId, server } from '@/test/backend'
import { renderLoggedIn } from '@/test/session'

/** Jane, logged in, is user 1 and an admin. */
const ADMIN = { role: 'ADMIN' as const, seq: 1 }

/** Others besides the logged-in Jane (1): Bob (2), then users 3, 4, ... */
function addOthers(count = 1) {
  addUser({ seq: 2, email: 'bob@example.com', firstName: 'Bob', lastName: 'Stone' })
  for (let i = 3; i <= count + 1; i++)
    addUser({ seq: i, email: `user${i}@example.com`, firstName: `User${i}`, lastName: null })
}

/** The page of user number `seq`. */
const userPage = (seq: number) => `/admin/users/${publicId(seq)}`

const table = () => screen.findByRole('table', { name: 'Users' })
const rows = async () =>
  within(await table())
    .getAllByRole('row')
    .slice(1) // without the header

async function openAction(view: Awaited<ReturnType<typeof renderLoggedIn>>, button: string) {
  await view.user.click(await screen.findByRole('button', { name: button }))
  return within(await screen.findByRole('alertdialog'))
}

describe('who sees the admin pages', () => {
  it('hides them from a regular user, and sends one back to the account', async () => {
    const view = await renderLoggedIn('/admin/users')
    await waitFor(() => expect(view.location()).toBe('/account'))
    expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument()
    await view.user.click(screen.getByRole('button', { name: /^Account menu/ }))
    expect(screen.queryByRole('menuitem', { name: 'Admin' })).not.toBeInTheDocument()
  })

  it('shows admins the link, which opens the user list', async () => {
    const view = await renderLoggedIn('/account', ADMIN)
    await view.user.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Admin' }))
    await waitFor(() => expect(view.location()).toBe('/admin/users'))
    expect(await table()).toBeInTheDocument()
  })

  it('moves an admin who lost the role meanwhile back to the account', async () => {
    addOthers(25)
    const view = await renderLoggedIn('/admin/users', ADMIN)
    await table()
    db.users.get('jane@example.com')!.role = 'USER' // another admin demoted Jane
    await view.user.click(screen.getByRole('button', { name: /Next/ }))
    await waitFor(() => expect(view.location()).toBe('/account'))
    expect(await screen.findByText('You don’t have access to that any more.')).toBeInTheDocument()
  })
})

describe('the user list', () => {
  it('shows each user with role and status, 20 a page', async () => {
    addOthers(25) // 26 users with Jane
    db.users.get('bob@example.com')!.locked = true
    db.users.get('bob@example.com')!.twoFactor = true
    db.users.get('user3@example.com')!.verified = false
    const view = await renderLoggedIn('/admin/users', ADMIN)
    expect(await screen.findByText('26 accounts, oldest first.')).toBeInTheDocument()
    const first = await rows()
    expect(first).toHaveLength(20)
    expect(first[0]).toHaveTextContent('Jane Doe')
    expect(first[0]).toHaveTextContent('Admin')
    expect(first[1]).toHaveTextContent('Bob Stone')
    expect(first[1]).toHaveTextContent('Locked')
    expect(first[1]).toHaveTextContent('2FA')
    expect(first[2]).toHaveTextContent('Unverified')
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Previous/ })).toBeDisabled()

    await view.user.click(screen.getByRole('button', { name: /Next/ }))
    await waitFor(() => expect(view.location()).toBe('/admin/users?page=2'))
    await waitFor(async () => expect(await rows()).toHaveLength(6))
    expect(screen.getByRole('button', { name: /Next/ })).toBeDisabled()
  })

  it('offers the first page when the page asked for is empty', async () => {
    const view = await renderLoggedIn('/admin/users?page=9', ADMIN)
    await view.user.click(await screen.findByRole('button', { name: 'Go to the first page' }))
    await waitFor(() => expect(view.location()).toBe('/admin/users'))
  })

  it('opens a user, and goes back to the same page of the list', async () => {
    addOthers(25)
    const view = await renderLoggedIn('/admin/users?page=2', ADMIN)
    await view.user.click(await screen.findByRole('link', { name: 'User21' }))
    expect(await screen.findByRole('heading', { name: 'User21', level: 1 })).toBeInTheDocument()
    expect(view.location()).toBe(userPage(21))
    await view.user.click(screen.getByRole('link', { name: 'All users' }))
    expect(view.location()).toBe('/admin/users?page=2')
  })
})

describe('a user’s page', () => {
  it('locks the account with the admin’s password, and unlocks it', async () => {
    addOthers()
    const view = await renderLoggedIn(userPage(2), ADMIN)
    let dialog = await openAction(view, 'Lock')
    await view.user.type(dialog.getByLabelText('Your password'), 'correct-horse-battery')
    await view.user.click(dialog.getByRole('button', { name: 'Lock' }))
    expect(await screen.findByText('Account locked. Every session ended.')).toBeInTheDocument()
    expect(db.users.get('bob@example.com')?.locked).toBe(true)
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())

    dialog = await openAction(view, 'Unlock')
    await view.user.type(dialog.getByLabelText('Your password'), 'correct-horse-battery')
    await view.user.click(dialog.getByRole('button', { name: 'Unlock' }))
    await screen.findByText('Account unlocked.')
    expect(db.users.get('bob@example.com')?.locked).toBe(false)
  })

  it('shows a wrong password in the dialog, and keeps the admin logged in', async () => {
    addOthers()
    const view = await renderLoggedIn(userPage(2), ADMIN)
    const dialog = await openAction(view, 'Make admin')
    await view.user.type(dialog.getByLabelText('Your password'), 'not-my-password')
    await view.user.click(dialog.getByRole('button', { name: 'Make admin' }))
    expect(await dialog.findByText('This isn’t your password.')).toBeInTheDocument()
    // Still logged in: the session is alive, and the page behind the dialog still has the menu.
    expect(db.cookieSession).toBe('jane@example.com')
    expect(screen.getByRole('button', { name: /^Account menu/, hidden: true })).toBeInTheDocument()
    expect(db.users.get('bob@example.com')?.role).toBe('USER')
  })

  it('makes a user an admin, and the list shows it', async () => {
    addOthers()
    const view = await renderLoggedIn(userPage(2), ADMIN)
    const dialog = await openAction(view, 'Make admin')
    await view.user.type(dialog.getByLabelText('Your password'), 'correct-horse-battery')
    await view.user.click(dialog.getByRole('button', { name: 'Make admin' }))
    expect(await screen.findByRole('button', { name: 'Remove admin' })).toBeInTheDocument()
    await view.user.click(screen.getByRole('link', { name: 'All users' }))
    await waitFor(async () => expect((await rows())[1]).toHaveTextContent('Admin'))
  })

  it('turns off two-factor authentication only when it’s on', async () => {
    addOthers()
    db.users.get('bob@example.com')!.twoFactor = true
    const view = await renderLoggedIn(userPage(2), ADMIN)
    const dialog = await openAction(view, 'Turn off')
    await view.user.type(dialog.getByLabelText('Your password'), 'correct-horse-battery')
    await view.user.click(dialog.getByRole('button', { name: 'Turn off' }))
    await screen.findByText('Two-factor authentication is off. They were emailed.')
    expect(screen.queryByRole('button', { name: 'Turn off' })).not.toBeInTheDocument()
  })

  it('shows the backend’s reason for a refusal', async () => {
    addOthers()
    server.use(
      http.put(`${API}/api/v1/admin/users/:id/role`, () =>
        problem(409, 'ADMIN_ACTION_REFUSED', { detail: 'This email is listed in AUTH_ADMIN_EMAILS.' }),
      ),
    )
    db.users.get('bob@example.com')!.role = 'ADMIN'
    const view = await renderLoggedIn(userPage(2), ADMIN)
    const dialog = await openAction(view, 'Remove admin')
    await view.user.type(dialog.getByLabelText('Your password'), 'correct-horse-battery')
    await view.user.click(dialog.getByRole('button', { name: 'Remove admin' }))
    expect(await dialog.findByRole('alert')).toHaveTextContent('This email is listed in AUTH_ADMIN_EMAILS.')
  })

  it('marks the admin’s own page, and disables what admins can’t do to themselves', async () => {
    await renderLoggedIn(userPage(1), ADMIN)
    expect(await screen.findByText('You')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Lock' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Remove admin' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Log out everywhere' })).toBeEnabled()
  })

  it('logging yourself out everywhere goes to the login page', async () => {
    const view = await renderLoggedIn(userPage(1), ADMIN)
    const dialog = await openAction(view, 'Log out everywhere')
    expect(dialog.getByText(/This logs you out too/)).toBeInTheDocument()
    await view.user.type(dialog.getByLabelText('Your password'), 'correct-horse-battery')
    await view.user.click(dialog.getByRole('button', { name: 'Log out everywhere' }))
    await waitFor(() => expect(view.location()).toBe('/login'))
  })

  it.each([publicId(999), '2', 'abc'])('says there’s no user %s', async (id) => {
    await renderLoggedIn(`/admin/users/${id}`, ADMIN)
    expect(await screen.findByText('No such user')).toBeInTheDocument()
  })
})
