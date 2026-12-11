import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { APP_CODE, RECOVERY_CODES, db } from '@/test/backend'
import { renderLoggedIn } from '@/test/session'

const card = async () =>
  (await screen.findByRole('heading', { name: /Two-factor authentication/ })).closest<HTMLElement>(
    '[data-slot="card"]',
  )!

describe('turning on two-factor authentication', () => {
  it('goes from the password to the QR code to the recovery codes', async () => {
    const view = await renderLoggedIn('/account/security')
    const section = within(await card())
    expect(await section.findByText('Off')).toBeInTheDocument()
    await view.user.click(section.getByRole('button', { name: 'Turn on' }))

    await view.user.type(section.getByLabelText('Password'), 'correct-horse-battery')
    await view.user.click(section.getByRole('button', { name: 'Continue' }))

    expect(await section.findByTitle('QR code for your authenticator app')).toBeInTheDocument()
    expect(section.getByLabelText('Setup key')).toHaveTextContent('JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP')
    // The 6th digit sends it.
    await view.user.type(section.getByLabelText('2. Type the 6-digit code the app shows'), APP_CODE)

    const codes = await section.findByRole('list', { name: 'Recovery codes' })
    expect(
      within(codes)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(RECOVERY_CODES)
    expect(db.users.get('jane@example.com')?.twoFactor).toBe(true)

    await view.user.click(section.getByRole('button', { name: 'I’ve saved them' }))
    expect(await section.findByText('10 of 10 recovery codes left.')).toBeInTheDocument()
    expect(section.getByText('On')).toBeInTheDocument()
  })

  it('puts a wrong password on its field', async () => {
    const view = await renderLoggedIn('/account/security')
    const section = within(await card())
    await view.user.click(await section.findByRole('button', { name: 'Turn on' }))
    await view.user.type(section.getByLabelText('Password'), 'not-my-password')
    await view.user.click(section.getByRole('button', { name: 'Continue' }))
    expect(await section.findByText('This isn’t your password.')).toBeInTheDocument()
    expect(section.getByLabelText('Password')).toHaveFocus()
  })

  it('clears a wrong first code and says what to check', async () => {
    const view = await renderLoggedIn('/account/security')
    const section = within(await card())
    await view.user.click(await section.findByRole('button', { name: 'Turn on' }))
    await view.user.type(section.getByLabelText('Password'), 'correct-horse-battery')
    await view.user.click(section.getByRole('button', { name: 'Continue' }))
    const code = await section.findByLabelText('2. Type the 6-digit code the app shows')
    await view.user.type(code, '000000')
    expect(await section.findByText(/That code is wrong/)).toBeInTheDocument()
    expect(code).toHaveValue('')
    expect(db.users.get('jane@example.com')?.twoFactor).toBe(false)
  })

  it('asks a Google account to set a password first', async () => {
    await renderLoggedIn('/account/security', { hasPassword: false })
    const section = within(await card())
    expect(await section.findByText(/your account has none yet: set one first/)).toBeInTheDocument()
    expect(section.queryByRole('button', { name: 'Turn on' })).not.toBeInTheDocument()
  })
})

describe('with two-factor authentication on', () => {
  function renderWithTwoFactor(recoveryCodes = RECOVERY_CODES) {
    db.totp.recoveryCodes = [...recoveryCodes]
    return renderLoggedIn('/account/security', { twoFactor: true })
  }

  async function openDialog(name: string) {
    const view = await renderWithTwoFactor()
    const section = within(await card())
    await view.user.click(await section.findByRole('button', { name }))
    return { view, dialog: within(await screen.findByRole('alertdialog')) }
  }

  it('warns when few recovery codes are left', async () => {
    await renderWithTwoFactor(RECOVERY_CODES.slice(0, 2))
    const section = within(await card())
    expect(await section.findByText(/Only 2 of 10 recovery codes left/)).toBeInTheDocument()
  })

  it('turns it off with the password and a code', async () => {
    const { view, dialog } = await openDialog('Turn off')
    await view.user.type(dialog.getByLabelText('Password'), 'correct-horse-battery')
    await view.user.type(dialog.getByLabelText('Code from your app'), APP_CODE)
    await view.user.click(dialog.getByRole('button', { name: 'Turn off' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(db.users.get('jane@example.com')?.twoFactor).toBe(false)
    expect(await within(await card()).findByRole('button', { name: 'Turn on' })).toBeInTheDocument()
  })

  it('takes a recovery code instead, and shows new ones', async () => {
    const { view, dialog } = await openDialog('New recovery codes')
    await view.user.type(dialog.getByLabelText('Password'), 'correct-horse-battery')
    await view.user.type(dialog.getByLabelText('Code from your app'), RECOVERY_CODES[3]!)
    await view.user.click(dialog.getByRole('button', { name: 'Get new codes' }))
    const codes = await screen.findByRole('list', { name: 'Recovery codes' })
    expect(within(codes).getAllByRole('listitem')[0]).toHaveTextContent('wxyze-fghia')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('shows a wrong password and a wrong code on their fields', async () => {
    const { view, dialog } = await openDialog('Turn off')
    await view.user.type(dialog.getByLabelText('Password'), 'not-my-password')
    await view.user.type(dialog.getByLabelText('Code from your app'), '999999')
    await view.user.click(dialog.getByRole('button', { name: 'Turn off' }))
    expect(await dialog.findByText('This isn’t your password.')).toBeInTheDocument()

    await view.user.clear(dialog.getByLabelText('Password'))
    await view.user.type(dialog.getByLabelText('Password'), 'correct-horse-battery')
    await view.user.click(dialog.getByRole('button', { name: 'Turn off' }))
    expect(await dialog.findByText('That code is wrong, or the recovery code was used already.')).toBeInTheDocument()
    expect(db.users.get('jane@example.com')?.twoFactor).toBe(true)
  })

  it('checks the code’s shape before sending', async () => {
    const { view, dialog } = await openDialog('Turn off')
    await view.user.type(dialog.getByLabelText('Password'), 'correct-horse-battery')
    await view.user.type(dialog.getByLabelText('Code from your app'), '12345')
    await view.user.click(dialog.getByRole('button', { name: 'Turn off' }))
    expect(await dialog.findByText('Enter the 6 digits from your app, or a recovery code')).toBeInTheDocument()
  })
})
