// Dates from the API are ISO-8601 in UTC; these show them in the user's time zone.

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
]

/** "11 Dec 2026, 14:05", in the user's locale and time zone. */
export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso))
}

/** "5 minutes ago", "yesterday", "in 3 weeks"; "just now" under a minute. */
export function formatRelative(iso: string, now: number = Date.now()): string {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000)
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return relative.format(Math.trunc(seconds / size), unit)
  }
  return 'just now'
}

const ISO_DURATION = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/

/** "PT15M" → 900; null for anything else than days, hours, minutes and seconds. */
export function parseDuration(iso: string): number | null {
  const match = ISO_DURATION.exec(iso)
  if (!match || iso === 'P' || iso.endsWith('T')) return null
  const [days = 0, hours = 0, minutes = 0, seconds = 0] = match.slice(1).map((part) => Number(part ?? 0))
  return Math.round(days * 86400 + hours * 3600 + minutes * 60 + seconds)
}

/**
 * "PT15M" → "15 minutes", "PT24H" → "24 hours", "P7D" → "7 days", "PT1H30M" → "90 minutes":
 * the way the emails say them (the backend's TokenPurpose#inWords). Null if it isn't a duration.
 */
export function formatDuration(iso: string): string | null {
  const seconds = parseDuration(iso)
  if (seconds === null || seconds <= 0) return null
  if (seconds % 86400 === 0 && seconds > 86400) return plural(seconds / 86400, 'day')
  if (seconds % 3600 === 0) return plural(seconds / 3600, 'hour')
  if (seconds % 60 === 0) return plural(seconds / 60, 'minute')
  return plural(seconds, 'second')
}

function plural(amount: number, unit: string): string {
  return `${amount} ${unit}${amount === 1 ? '' : 's'}`
}
