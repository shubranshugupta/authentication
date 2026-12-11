import { useMutation } from '@tanstack/react-query'
import { Loader2Icon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import { AuthCard } from '@/components/layout/AuthCard'
import { ResultCard } from '@/components/layout/ResultCard'
import { Button } from '@/components/ui/button'
import { GOOGLE_SIGN_IN_URL, exchangeGoogleCode } from '@/lib/api/auth'
import { ErrorCode, describeError, isApiError } from '@/lib/api/errors'
import { useAuth } from '@/lib/auth/context'
import { forgetGoogleNext, readGoogleNext, rememberGoogleNext } from '@/lib/auth/google-next'
import type { TwoFactorLocationState } from './TwoFactorPage'

/** What the backend's #error=... means, in words. Each reason says nothing a stranger mustn't know. */
const REASONS: Record<string, { title: string; text: string }> = {
  GOOGLE_SIGN_IN_FAILED: {
    title: 'The Google sign-in didn’t finish',
    text: 'It was cancelled, or took too long. Try again.',
  },
  EMAIL_NOT_VERIFIED: {
    title: 'Google didn’t confirm your email',
    text: 'We can only use a Google account whose email Google has verified. Verify it at Google, or log in with your password.',
  },
  OTHER_GOOGLE_ACCOUNT: {
    title: 'A different Google account is linked',
    text: 'Your account with this email is linked to another Google account. Continue with that one, or log in with your password.',
  },
  EMAIL_UNAVAILABLE: {
    title: 'This email can’t be used yet',
    text: 'An account recently changed its email to this address, and that change can still be undone. Try again in a few days, or log in with your password.',
  },
  ACCOUNT_LOCKED: {
    title: 'This account is locked',
    text: 'Contact the administrator for help.',
  },
}

const UNKNOWN_REASON = {
  title: 'We couldn’t sign you in with Google',
  text: 'Try again, or log in with your password.',
}

/**
 * Where the backend sends the browser back from Google: /login/google#code=... or #error=...
 * The fragment never reaches a server, a log or a Referer; this page reads it, takes it out
 * of the address bar, and exchanges the code for a session.
 */
export function GoogleSignInPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const { signIn } = useAuth()
  // Read once: the fragment is gone from the URL after the first render's effect.
  const [fragment] = useState(() => new URLSearchParams(location.hash.slice(1)))
  const [next] = useState(readGoogleNext)
  const code = fragment.get('code')
  const reason = fragment.get('error')
  const search = next ? `?next=${encodeURIComponent(next)}` : ''

  const { mutate, ...exchange } = useMutation({
    mutationFn: exchangeGoogleCode,
    onSuccess: async (res) => {
      if (res.secondFactorRequired && res.challenge) {
        // As after a password: the challenge in router state, ?next= along.
        await navigate(
          { pathname: '/login/2fa', search },
          { replace: true, state: { challenge: res.challenge } satisfies TwoFactorLocationState },
        )
      } else if (res.accessToken) {
        await signIn(res.accessToken) // GuestOnly then moves on to ?next= or the account
      }
    },
  })

  // The code works once, and StrictMode runs effects twice in development: the ref keeps
  // it to one request. ?next= comes back into the URL, where GuestOnly looks for it.
  const started = useRef(false)
  useEffect(() => {
    if (started.current || (!code && !reason)) return
    started.current = true
    forgetGoogleNext()
    void navigate({ pathname: '/login/google', search }, { replace: true })
    if (code) mutate(code)
  }, [code, reason, search, navigate, mutate])

  if (!code && !reason) return <Navigate to="/login" replace />

  const loginLink = (
    <Button asChild size="lg" variant="outline" className="w-full">
      <Link to={{ pathname: '/login', search }}>Log in with a password</Link>
    </Button>
  )
  const tryAgain = (
    <Button asChild size="lg" className="w-full">
      <a href={GOOGLE_SIGN_IN_URL} onClick={() => rememberGoogleNext(next)}>
        Try Google again
      </a>
    </Button>
  )

  if (reason) {
    const { title, text } = REASONS[reason] ?? UNKNOWN_REASON
    return (
      <ResultCard icon="error" title={title} text={text}>
        {reason !== 'ACCOUNT_LOCKED' && reason !== 'EMAIL_UNAVAILABLE' && tryAgain}
        {loginLink}
      </ResultCard>
    )
  }

  if (exchange.error)
    return (
      <ResultCard
        icon="error"
        title="We couldn’t sign you in with Google"
        text={
          isApiError(exchange.error, ErrorCode.INVALID_CODE)
            ? 'The sign-in took too long, or was used already. Try again.'
            : describeError(exchange.error)
        }
      >
        {tryAgain}
        {loginLink}
      </ResultCard>
    )

  return (
    <AuthCard title="Signing you in with Google">
      <output className="flex justify-center py-4">
        <Loader2Icon className="size-6 animate-spin text-muted-foreground" aria-hidden />
        <span className="sr-only">Signing you in</span>
      </output>
    </AuthCard>
  )
}
