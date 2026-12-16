import { expect, test, type Page } from '@playwright/test'
import { API_URL, APP_URL, PASSWORD, codeIn, createUser, latestMail, uniqueEmail } from './support'

// Only in CI's branded run: the backend, the notification service and the web image set up as
// a company with its own brand would (APP_NAME=Acme, e2e/brand/, Cloudflare Turnstile's test
// keys). The web app is the Docker image there, so its Content Security Policy is enforced.
const APP_NAME = process.env.E2E_APP_NAME
test.skip(!APP_NAME, 'Only in the branded run (E2E_APP_NAME)')

/** Fails the test on anything the Content Security Policy blocks. */
function watchCsp(page: Page) {
  const blocked: string[] = []
  page.on('console', (message) => {
    if (message.text().includes('Content Security Policy')) blocked.push(message.text())
  })
  return () => expect(blocked, 'blocked by the Content Security Policy').toEqual([])
}

test('the web app shows the company’s name and logo, and the CAPTCHA', async ({ page }) => {
  const noCspErrors = watchCsp(page)
  await page.goto('/login')
  const home = page.getByRole('link', { name: APP_NAME, exact: true })
  await expect(home).toBeVisible()
  // The logo loaded: it isn't the shield shown when it fails.
  await expect.poll(() => home.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
  await expect(page).toHaveTitle(`Log in · ${APP_NAME}`)
  // The tab's icon, and index.html's title before the app starts.
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', /logo\.png$/)
  const html = await (await page.request.get('/login')).text()
  expect(html).toContain(`<title>${APP_NAME}</title>`)

  await page.goto('/register')
  // Turnstile's frame sits in a closed shadow root, so it's found among the page's frames. Its
  // test site key passes everyone, after a moment, with a dummy token.
  await expect
    .poll(() => page.frames().some((frame) => frame.url().startsWith('https://challenges.cloudflare.com/')), {
      timeout: 15_000,
    })
    .toBe(true)
  await expect(page.locator('input[name="cf-turnstile-response"]')).toHaveValue(/\S/, { timeout: 15_000 })
  await page.getByLabel('First name').fill('Brandy')
  await page.getByLabel('Email').fill(uniqueEmail('branded'))
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await expect(page.getByRole('button', { name: 'Create account' })).toBeEnabled({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page).toHaveURL(/\/check-email$/)

  await expect(page.locator('body')).not.toContainText('AuthCore')
  noCspErrors()
})

test('registering through the API needs the CAPTCHA', async ({ request }) => {
  const res = await request.post(`${API_URL}/api/v1/auth/register`, {
    headers: { Origin: APP_URL },
    data: { firstName: 'No', email: uniqueEmail('no-captcha'), password: PASSWORD },
  })
  expect(res.status()).toBe(400)
  expect((await res.json()).code).toBe('CAPTCHA_FAILED')

  const settings = await (await request.get(`${API_URL}/api/v1/auth/settings`)).json()
  expect(settings.captcha).toEqual({ provider: 'turnstile', siteKey: expect.any(String) })
})

test('the emails carry the company’s name and logo, and the replaced template', async ({ request }) => {
  const { email } = await createUser('branded-mail')

  const verify = await latestMail(email, 'Verify')
  expect(verify.From.Name).toBe(APP_NAME)
  expect(verify.HTML).toContain(`Cheers,<br>${APP_NAME}`)
  expect(verify.HTML).toContain('cid:logo')
  expect(verify.HTML).not.toContain('AuthCore')
  expect(verify.Inline).toContainEqual(expect.objectContaining({ ContentID: 'logo', ContentType: 'image/png' }))

  await request.post(`${API_URL}/api/v1/auth/password-reset`, { headers: { Origin: APP_URL }, data: { email } })
  const reset = await latestMail(email, 'Password Reset')
  expect(reset.HTML).toContain(`this is ${APP_NAME}’s replaced template`)
  expect(codeIn(reset.Text)).toMatch(/^\d{8}$/)
  expect(reset.Inline).toContainEqual(expect.objectContaining({ ContentID: 'logo' }))
})
