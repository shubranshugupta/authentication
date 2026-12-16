import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { useTheme } from '@/lib/theme/context'

/** Cloudflare's script. The web image's CSP allows it when CAPTCHA_ENABLED=true. */
export const TURNSTILE_SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

type RenderOptions = {
  sitekey: string
  action?: string
  theme?: 'light' | 'dark' | 'auto'
  size?: 'normal' | 'flexible' | 'compact'
  callback?: (token: string) => void
  'expired-callback'?: () => void
  'error-callback'?: (code: string) => void
}

/** The part of window.turnstile the app uses. */
export type TurnstileApi = {
  render: (container: HTMLElement, options: RenderOptions) => string | undefined
  reset: (widgetId: string) => void
  remove: (widgetId: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

/** The flexible widget is at least this wide; narrower forms (phones under ~380px) get the compact one. */
const FLEXIBLE_MIN_WIDTH = 300

let loading: Promise<TurnstileApi> | null = null

/** Adds Cloudflare's script once; a failed load can be tried again by the next widget. */
function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = TURNSTILE_SCRIPT
    script.async = true
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('No turnstile')))
    script.onerror = () => {
      script.remove()
      reject(new Error('Turnstile did not load'))
    }
    document.head.appendChild(script)
  }).catch((error: unknown) => {
    loading = null
    throw error
  })
  return loading
}

export type TurnstileHandle = {
  /** A token works once: get a new one after the form was sent. */
  reset: () => void
}

type TurnstileProps = {
  siteKey: string
  /** What the backend sees as the token's action, e.g. "register". */
  action: string
  /** The token once the visitor passed; null when it expired or failed. */
  onToken: (token: string | null) => void
  ref?: Ref<TurnstileHandle>
}

/** Cloudflare Turnstile: most visitors pass without doing anything, others tick a box. */
export function Turnstile({ siteKey, action, onToken, ref }: TurnstileProps) {
  const { resolvedTheme } = useTheme()
  const container = useRef<HTMLDivElement>(null)
  const widget = useRef<{ api: TurnstileApi; id: string } | null>(null)
  const onTokenRef = useRef(onToken)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    onTokenRef.current = onToken
  })

  useImperativeHandle(ref, () => ({
    reset: () => {
      onTokenRef.current(null)
      if (widget.current) widget.current.api.reset(widget.current.id)
    },
  }))

  useEffect(() => {
    let cancelled = false
    loadTurnstile().then(
      (api) => {
        if (cancelled || !container.current) return
        setFailed(false)
        const id = api.render(container.current, {
          sitekey: siteKey,
          action,
          theme: resolvedTheme,
          size: container.current.offsetWidth >= FLEXIBLE_MIN_WIDTH ? 'flexible' : 'compact',
          callback: (token) => onTokenRef.current(token),
          'expired-callback': () => onTokenRef.current(null),
          'error-callback': () => onTokenRef.current(null),
        })
        if (id !== undefined) widget.current = { api, id }
      },
      () => {
        if (!cancelled) setFailed(true)
      },
    )
    return () => {
      cancelled = true
      if (widget.current) widget.current.api.remove(widget.current.id)
      widget.current = null
      onTokenRef.current(null)
    }
  }, [siteKey, action, resolvedTheme])

  return (
    <div>
      <div ref={container} data-testid="turnstile" />
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          The check that you’re a person couldn’t load. Check your connection, allow challenges.cloudflare.com if you
          block scripts, then reload the page.
        </p>
      )}
    </div>
  )
}
