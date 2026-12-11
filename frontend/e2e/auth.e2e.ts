import { expect, test } from '@playwright/test'
import { PASSWORD, accountMenu, codeIn, createUser, latestEmail, logIn, logOut, uniqueEmail } from './support'

test('register, verify the email, log in and log out', async ({ page }) => {
  const email = uniqueEmail('register')

  await page.goto('/register')
  await page.getByLabel('First name').fill('Erin')
  await page.getByLabel('Last name').fill('Tester')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page).toHaveURL(/\/check-email$/)
  await expect(page.getByText(email)).toBeVisible()

  // Not verified yet: the login says so.
  await logIn(page, email)
  await expect(page.getByRole('alert')).toContainText('Verify your email first')

  // The link in the email opens /verify-email in the app.
  const link = (await latestEmail(email, 'Verify')).match(/https?:\/\/\S+\/verify-email\?token=[^\s"<>]+/)![0]
  await page.goto(link.replace(/^https?:\/\/[^/]+/, ''))
  await expect(page.getByRole('heading', { name: 'Your email is verified' })).toBeVisible()
  await expect(page).toHaveURL(/\/verify-email$/) // the token left the address bar

  await page.getByRole('link', { name: 'Log in' }).click()
  await logIn(page, email)
  await expect(accountMenu(page)).toHaveAccessibleName('Account menu for Erin Tester, ET')
  await expect(page).toHaveURL(/\/account$/)

  // A reload keeps the session: the refresh cookie brings it back.
  await page.reload()
  await expect(accountMenu(page)).toBeVisible()

  await logOut(page)
  await page.goto('/account')
  await expect(page).toHaveURL(/\/login\?next=%2Faccount$/)
})

test('a wrong password says so, without saying whether the email exists', async ({ page }) => {
  const { email } = await createUser('wrong-password')
  await logIn(page, email, 'not-the-password-1')
  await expect(page.getByRole('alert')).toHaveText('Email or password is wrong.')
  await logIn(page, uniqueEmail('nobody'), 'not-the-password-1')
  await expect(page.getByRole('alert')).toHaveText('Email or password is wrong.')
})

test('reset a forgotten password with the emailed code', async ({ page }) => {
  const { email } = await createUser('reset')
  const newPassword = 'e2e-new-password-67890'

  await page.goto('/login')
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByRole('link', { name: 'Forgot password?' }).click()
  await expect(page.getByLabel('Email')).toHaveValue(email) // carried over from the login form
  await page.getByRole('button', { name: /Send/ }).click()
  await expect(page).toHaveURL(/\/reset-password$/)

  // A wrong code is refused before the right one works.
  await page.getByLabel('Code from the email').pressSequentially('00000000')
  await page.getByLabel('New password', { exact: true }).fill(newPassword)
  await page.getByRole('button', { name: /Reset password/ }).click()
  await expect(page.getByRole('alert')).toBeVisible()

  const code = codeIn(await latestEmail(email, 'Password Reset'))
  const codeInput = page.getByLabel('Code from the email')
  for (let i = 0; i < 8; i++) await codeInput.press('Backspace')
  await codeInput.pressSequentially(code)
  await page.getByRole('button', { name: /Reset password/ }).click()
  await expect(page).toHaveURL(/\/login$/)

  await logIn(page, email, PASSWORD)
  await expect(page.getByRole('alert')).toHaveText('Email or password is wrong.')
  await logIn(page, email, newPassword)
  await expect(accountMenu(page)).toBeVisible()
})
