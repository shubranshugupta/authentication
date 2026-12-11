import { describe, expect, it } from 'vitest'
import { formatRelative } from './format'

const NOW = Date.parse('2026-12-11T12:00:00Z')

describe('formatRelative', () => {
  it.each([
    ['2026-12-11T11:59:30Z', 'just now'],
    ['2026-12-11T11:55:00Z', '5 minutes ago'],
    ['2026-12-11T09:00:00Z', '3 hours ago'],
    ['2026-12-10T12:00:00Z', 'yesterday'],
    ['2026-12-25T12:00:00Z', 'in 2 weeks'],
  ])('%s → %s', (iso, text) => {
    expect(formatRelative(iso, NOW)).toBe(text)
  })
})
