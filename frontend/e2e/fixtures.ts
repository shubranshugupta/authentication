import { expect, test as base } from '@playwright/test'

/**
 * Playwright's test, failing any test whose pages hit the Content Security Policy: a script,
 * style, image, frame or request the CSP blocks. Only the Docker image (nginx) sends the CSP,
 * so this bites where the tests run against the image (CI's branded run), and catches a CSP
 * mistake there instead of in production. Vite's preview server sends none.
 */
export const test = base.extend<{ contentSecurityPolicy: void }>({
  contentSecurityPolicy: [
    async ({ context }, use) => {
      const blocked: string[] = []
      context.on('console', (message) => {
        if (message.text().includes('Content Security Policy')) blocked.push(message.text())
      })
      await use()
      expect(blocked, 'blocked by the Content Security Policy').toEqual([])
    },
    { auto: true },
  ],
})

export { expect }
