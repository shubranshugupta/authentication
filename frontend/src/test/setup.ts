import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, vi } from 'vitest'
import { setAccessToken } from '@/lib/api/client'
import { resetDb, server } from './backend'

// findBy* waits 1 s by default. With every test file running at once, a lazily loaded
// account page can take longer than that to appear, and a test fails for no real reason.
configure({ asyncUtilTimeout: 3000 })

// The fake backend. A request it has no handler for fails the test.
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterAll(() => server.close())

// jsdom has no matchMedia. Tests change the system theme with setSystemDark().
let systemDark = false
const listeners = new Set<(event: MediaQueryListEvent) => void>()

export function setSystemDark(dark: boolean) {
  systemDark = dark
  for (const listener of listeners) listener({ matches: dark } as MediaQueryListEvent)
}

vi.stubGlobal('matchMedia', (query: string) => ({
  get matches() {
    return query.includes('dark') ? systemDark : false
  },
  media: query,
  onchange: null,
  addEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) => listeners.add(listener),
  removeEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) => listeners.delete(listener),
  addListener: () => {},
  removeListener: () => {},
  dispatchEvent: () => false,
}))

// Radix menus use these, and jsdom lacks them.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverStub)
Element.prototype.scrollIntoView ??= () => {}
Element.prototype.hasPointerCapture ??= () => false
Element.prototype.releasePointerCapture ??= () => {}
// input-otp uses it to place its caret.
document.elementFromPoint ??= () => null

afterEach(() => {
  cleanup()
  server.resetHandlers()
  resetDb()
  setAccessToken(null)
  localStorage.clear()
  sessionStorage.clear()
  systemDark = false
  listeners.clear()
  document.documentElement.className = ''
  document.documentElement.removeAttribute('style')
})
