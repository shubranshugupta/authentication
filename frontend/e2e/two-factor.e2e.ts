import { expect, test } from '@playwright/test'
import { PASSWORD, accountMenu, createUser, latestEmail, logIn, logOut, nextCode } from './support'

test('turn on two-factor authentication, log in with the app and a recovery code, turn it off', async ({ page }) => {
  // Four app codes, each from a later 30-second step than the last: up to a minute of waiting.
  test.setTimeout(120_000)
  const { email } = await createUser('2fa')
  await logIn(page, email)
  await expect(accountMenu(page)).toBeVisible() // logged in before the next page load
  await page.goto('/account/security')
  const card = page.locator('[data-slot="card"]', {
    has: page.getByRole('heading', { name: /Two-factor authentication/ }),
  })

  // Turn it on: password, then the key from the QR code's step, then the app's code.
  await card.getByRole('button', { name: 'Turn on' }).click()
  await card.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await card.getByRole('button', { name: 'Continue' }).click()
  const secret = (await card.getByLabel('Setup key').textContent())!.replace(/\s/g, '')
  await expect(card.getByRole('img', { name: 'QR code for your authenticator app' })).toBeVisible()
  const codeBox = card.getByLabel('2. Type the 6-digit code the app shows')
  await codeBox.pressSequentially('000000')
  await expect(card.getByText(/That code is wrong/)).toBeVisible()
  await codeBox.pressSequentially(await nextCode(secret))

  const codeItems = card.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem')
  await expect(codeItems).toHaveCount(10)
  const recoveryCodes = await codeItems.allTextContents()
  await card.getByRole('button', { name: 'I’ve saved them' }).click()
  await expect(card.getByText('10 of 10 recovery codes left.')).toBeVisible()
  await latestEmail(email, 'Two-factor authentication is on')

  // Logging in now asks for the app's code. A wrong one says so.
  await logOut(page)
  await logIn(page, email)
  await expect(page).toHaveURL(/\/login\/2fa$/)
  await page.getByLabel('Code from your app').pressSequentially('000000')
  await expect(page.getByRole('alert')).toContainText('That code is wrong.')
  await page.getByLabel('Code from your app').pressSequentially(await nextCode(secret))
  await expect(accountMenu(page)).toBeVisible()

  // A recovery code works once.
  const [recovery] = recoveryCodes
  for (const attempt of ['first', 'second']) {
    await logOut(page)
    await logIn(page, email)
    await page.getByRole('button', { name: /Use a recovery code/ }).click()
    await page.getByLabel('Recovery code').fill(recovery!)
    await page.getByRole('button', { name: 'Log in', exact: true }).click()
    if (attempt === 'first') await expect(accountMenu(page)).toBeVisible()
    else await expect(page.getByRole('alert')).toHaveText('That recovery code is wrong, or was used already.')
  }
  await page.getByRole('button', { name: 'Use the code from your app' }).click()
  await page.getByLabel('Code from your app').pressSequentially(await nextCode(secret))
  await expect(accountMenu(page)).toBeVisible()

  // Turn it off with the password and a code.
  await page.goto('/account/security')
  await expect(card.getByText('9 of 10 recovery codes left.')).toBeVisible()
  await card.getByRole('button', { name: 'Turn off' }).click()
  const dialog = page.getByRole('alertdialog')
  await dialog.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await dialog.getByLabel('Code from your app').fill(await nextCode(secret))
  await dialog.getByRole('button', { name: 'Turn off' }).click()
  await expect(card.getByRole('button', { name: 'Turn on' })).toBeVisible()

  await logOut(page)
  await logIn(page, email)
  await expect(page).toHaveURL(/\/account$/)
})
