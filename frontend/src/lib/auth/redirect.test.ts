import { describe, expect, it } from 'vitest'
import { loginPath, safeNext } from './redirect'

describe('safeNext', () => {
  it.each(['/account', '/account/sessions?x=1', '/admin/users/5#top'])('keeps the app path %s', (path) => {
    expect(safeNext(path)).toBe(path)
  })

  it.each([null, '', 'https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)', 'account'])(
    'refuses %s',
    (next) => {
      expect(safeNext(next)).toBeNull()
    },
  )
})

describe('loginPath', () => {
  it('adds the page to come back to', () => {
    expect(loginPath('/account/sessions')).toBe('/login?next=%2Faccount%2Fsessions')
    expect(loginPath('/')).toBe('/login')
    expect(loginPath('https://evil.example')).toBe('/login')
  })
})
