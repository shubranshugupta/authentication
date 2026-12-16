import { describe, expect, it } from 'vitest'
import { formatDuration, formatRelative } from './format'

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

describe('formatDuration', () => {
  it.each([
    ['PT15M', '15 minutes'],
    ['PT1M', '1 minute'],
    ['PT24H', '24 hours'],
    ['PT1H', '1 hour'],
    ['PT1H30M', '90 minutes'],
    ['P2D', '2 days'],
    ['P30D', '30 days'],
    ['PT48H', '2 days'],
    ['PT90S', '90 seconds'],
  ])('%s → %s', (iso, text) => {
    expect(formatDuration(iso)).toBe(text)
  })

  it.each(['', 'P', 'PT', '15m', 'P1W', 'PT0S', 'P1Y'])('"%s" is not a lifetime', (iso) => {
    expect(formatDuration(iso)).toBeNull()
  })
})
