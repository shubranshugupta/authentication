import { useMutation } from '@tanstack/react-query'
import { Loader2Icon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { AuthCard } from '@/components/layout/AuthCard'
import { ResultCard } from '@/components/layout/ResultCard'
import { Button } from '@/components/ui/button'
import { confirmEmail } from '@/lib/api/auth'
import { ErrorCode, describeError, isApiError } from '@/lib/api/errors'
import { useAuth } from '@/lib/auth/context'
import { useLifetime } from '@/lib/settings'

/** Opened from the verification email: /verify-email?token=... */
export function VerifyEmailPage() {
  const [params] = useSearchParams()
  const [token] = useState(() => params.get('token'))
  const navigate = useNavigate()
  const { status } = useAuth()
  const linkLifetime = useLifetime('verificationLink')
  const { mutate, isSuccess, error } = useMutation({ mutationFn: confirmEmail })

  // The token works once, and StrictMode runs effects twice in development: the ref keeps
  // it to one request. Then the token leaves the address bar, so it isn't kept in history.
  const started = useRef(false)
  useEffect(() => {
    if (!token || started.current) return
    started.current = true
    mutate(token)
    void navigate('/verify-email', { replace: true })
  }, [token, mutate, navigate])

  const loggedIn = status === 'authenticated'
  const next = loggedIn ? (
    <Button asChild size="lg" className="w-full">
      <Link to="/account">Go to your account</Link>
    </Button>
  ) : (
    <Button asChild size="lg" className="w-full">
      <Link to="/login">Log in</Link>
    </Button>
  )

  if (!token)
    return (
      <ResultCard
        icon="error"
        title="This link is incomplete"
        text="Open the link in the email again. If it still doesn’t work, ask for a new one."
      >
        <NewLinkButton />
      </ResultCard>
    )

  if (isSuccess)
    return (
      <ResultCard icon="success" title="Your email is verified" text="Thanks! Your account is ready.">
        {next}
      </ResultCard>
    )

  if (isApiError(error, ErrorCode.INVALID_CODE))
    return (
      <ResultCard
        icon="error"
        title="This link has expired or was already used"
        text={`Links work once, for ${linkLifetime}. If you verified already, you can log in; otherwise, ask for a new link.`}
      >
        {next}
        <NewLinkButton variant="outline" />
      </ResultCard>
    )

  if (error)
    return (
      <ResultCard icon="error" title="We couldn’t verify your email" text={describeError(error)}>
        <Button size="lg" className="w-full" onClick={() => mutate(token)}>
          Try again
        </Button>
      </ResultCard>
    )

  return (
    <AuthCard title="Verifying your email">
      <output className="flex justify-center py-4">
        <Loader2Icon className="size-6 animate-spin text-muted-foreground" aria-hidden />
        <span className="sr-only">Verifying</span>
      </output>
    </AuthCard>
  )
}

function NewLinkButton({ variant = 'default' }: { variant?: 'default' | 'outline' }) {
  return (
    <Button asChild size="lg" variant={variant} className="w-full">
      <Link to="/check-email">Send me a new link</Link>
    </Button>
  )
}
