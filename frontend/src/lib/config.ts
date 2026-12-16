/**
 * The company's name and logo, from /config.js: the Docker image writes them there from
 * APP_NAME and LOGO_URL when the container starts, so one image works for any company.
 * Development and tests get AuthCore's; public/config.js can set others to preview a brand.
 */

const DEFAULT_APP_NAME = 'AuthCore'

/** Shown in the header, the tab's title and wherever the app names itself. */
export function appName(): string {
  return window.AUTHCORE_CONFIG?.appName?.trim() || DEFAULT_APP_NAME
}

/** The logo's address, or null for AuthCore's shield. */
export function logoUrl(): string | null {
  return window.AUTHCORE_CONFIG?.logoUrl?.trim() || null
}

/** For file names: "Acme Labs" → "acme-labs". */
export function appSlug(): string {
  return (
    appName()
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'account'
  )
}

/** At startup: the company's logo as the tab's icon. The title follows with each page. */
export function applyBranding() {
  const logo = logoUrl()
  if (!logo) return
  const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
  if (!icon) return
  icon.removeAttribute('type')
  icon.href = logo
}
