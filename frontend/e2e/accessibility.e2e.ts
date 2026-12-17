import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { PASSWORD, accountMenu, createUser, logIn } from './support'

// axe, the engine behind Lighthouse's accessibility score, on every page in both themes:
// contrast, labels, names, landmarks and the rest of WCAG 2.1 A and AA.

// `ready` is something that shows once the page has loaded: the h1, unless a dialog hides it.
async function expectAccessible(page: Page, ready = page.getByRole('heading', { level: 1 }).first()) {
  await expect(ready).toBeVisible()
  await page.waitForTimeout(400) // past the fade-ins, so colours are measured as they end up
  // Legacy mode runs all of axe in the page: its default opens a second, blank page at the end, which
  // sometimes hangs under load. There are no frames here for that page to help with.
  const { violations } = await new AxeBuilder({ page })
    .setLegacyMode()
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  const found = violations.map((v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)
  expect(found, `on ${page.url()}`).toEqual([])
}

const PUBLIC_PAGES = [
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/check-email',
  '/verify-email',
  '/undo-email-change',
  '/goodbye',
  '/no-such-page',
]
const ACCOUNT_PAGES = ['/account', '/account/security', '/account/sessions', '/account/email', '/account/delete']

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`${colorScheme} theme`, () => {
    test.use({ colorScheme })

    for (const path of PUBLIC_PAGES)
      test(`${path}`, async ({ page }) => {
        await page.goto(path)
        await expectAccessible(page)
      })

    test('a form showing its errors', async ({ page }) => {
      await page.goto('/register')
      await page.getByRole('button', { name: 'Create account' }).click()
      await expect(page.getByText('Enter your first name')).toBeVisible()
      await expectAccessible(page)
      await logIn(page, 'nobody-e2e@example.com', 'not-the-password-1')
      await expect(page.getByRole('alert')).toBeVisible()
      await expectAccessible(page)
    })

    test('the account pages, a dialog and the 2FA setup', async ({ page }) => {
      const { email } = await createUser(`a11y-${colorScheme}`)
      await logIn(page, email)
      await expect(accountMenu(page)).toBeVisible()
      for (const path of ACCOUNT_PAGES) {
        await page.goto(path)
        await expectAccessible(page)
      }
      await page.goto('/account/sessions')
      await page
        .getByRole('button', { name: /^Log out .* this device|^Log out/ })
        .first()
        .click()
      await expectAccessible(page, page.getByRole('alertdialog'))
      await page.keyboard.press('Escape')

      await page.goto('/account/security')
      await page.getByRole('button', { name: 'Turn on' }).click()
      await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
      await page.getByRole('button', { name: 'Continue' }).click()
      await expect(page.getByLabel('Setup key')).toBeVisible()
      await expectAccessible(page)
    })
  })
}

// One test for both themes: the admin's email is fixed, so two tests would register it at the
// same time, and the one told "already exists" could log in before the other had verified it.
test('the admin pages, in both themes', async ({ page }) => {
  const adminEmail = process.env.E2E_ADMIN_EMAIL
  test.skip(!adminEmail, 'Set E2E_ADMIN_EMAIL to an email in the backend’s AUTH_ADMIN_EMAILS.')
  await createUser('admin', adminEmail)
  await logIn(page, adminEmail!)
  await expect(accountMenu(page)).toBeVisible()
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    await page.goto('/admin/users')
    await expect(page.getByRole('table', { name: 'Users' }).getByRole('link').first()).toBeVisible()
    await expect(page.locator('html')).toHaveCSS('color-scheme', colorScheme)
    await expectAccessible(page)
    await page.getByRole('table', { name: 'Users' }).getByRole('link').first().click()
    await expectAccessible(page)
  }
})
