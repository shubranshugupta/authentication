import { describe, expect, it } from 'vitest'
import { email, newPassword } from './schemas'

describe('newPassword', () => {
  it('needs 12 characters, counted as the backend counts them', () => {
    expect(newPassword.safeParse('a'.repeat(11)).success).toBe(false)
    expect(newPassword.safeParse('a'.repeat(12)).success).toBe(true)
    // 6 emoji are 12 UTF-16 units but 6 characters.
    expect(newPassword.safeParse('😀'.repeat(6)).success).toBe(false)
    expect(newPassword.safeParse('😀'.repeat(12)).success).toBe(true)
  })

  it('allows at most 72 bytes', () => {
    expect(newPassword.safeParse('a'.repeat(72)).success).toBe(true)
    expect(newPassword.safeParse('a'.repeat(73)).success).toBe(false)
    // 19 emoji: 19 characters but 76 bytes.
    expect(newPassword.safeParse('😀'.repeat(19)).success).toBe(false)
  })
})

describe('email', () => {
  it('trims, and checks the format and the length', () => {
    expect(email.parse('  jane@example.com ')).toBe('jane@example.com')
    expect(email.safeParse('jane').success).toBe(false)
    expect(email.safeParse(`${'a'.repeat(250)}@x.io`).success).toBe(false)
  })
})
