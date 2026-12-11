import { useCallback, useEffect, useState } from 'react'

/** Seconds left before something may be done again, e.g. resending an email. */
export function useCooldown(initialSeconds = 0): [remaining: number, start: (seconds: number) => void] {
  const [until, setUntil] = useState(() => (initialSeconds > 0 ? Date.now() + initialSeconds * 1000 : 0))
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (until <= now) return
    const timer = setTimeout(() => setNow(Date.now()), Math.min(1000, until - now))
    return () => clearTimeout(timer)
  }, [until, now])

  const start = useCallback((seconds: number) => {
    const t = Date.now()
    setNow(t)
    setUntil(t + seconds * 1000)
  }, [])

  return [Math.max(0, Math.ceil((until - now) / 1000)), start]
}
