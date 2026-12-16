import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { MailCheckIcon } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useLocation } from 'react-router'
import { z } from 'zod'
import { FormAlert } from '@/components/form/FormAlert'
import { FormField } from '@/components/form/FormField'
import { SubmitButton } from '@/components/form/SubmitButton'
import { AuthCard } from '@/components/layout/AuthCard'
import { TextLink } from '@/components/layout/TextLink'
import { Button } from '@/components/ui/button'
import { FieldGroup } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { resendVerification } from '@/lib/api/auth'
import { ErrorCode, isApiError } from '@/lib/api/errors'
import { email as emailRule } from '@/lib/forms/schemas'
import { useLifetime } from '@/lib/settings'
import { useCooldown } from '@/lib/use-cooldown'

export type CheckEmailLocationState = { email?: string; justSent?: boolean } | null

/** The backend sends a new link at most once a minute. */
const RESEND_AFTER_SECONDS = 60

/** After registering, or to get a new verification link. */
export function CheckEmailPage() {
  const state = useLocation().state as CheckEmailLocationState
  const [email, setEmail] = useState(state?.email ?? '')
  const linkLifetime = useLifetime('verificationLink')
  const [cooldown, startCooldown] = useCooldown(state?.justSent ? RESEND_AFTER_SECONDS : 0)

  const resend = useMutation({
    mutationFn: resendVerification,
    onSuccess: (_, sentTo) => {
      setEmail(sentTo)
      startCooldown(RESEND_AFTER_SECONDS)
    },
    onError: (error) => {
      if (isApiError(error, ErrorCode.TOO_MANY_REQUESTS) && error.retryAfter) startCooldown(error.retryAfter)
    },
  })

  if (!email)
    return <AskForEmail onSubmit={(value) => resend.mutate(value)} pending={resend.isPending} error={resend.error} />

  return (
    <AuthCard
      title="Check your email"
      footer={
        <p>
          Verified already?{' '}
          <TextLink to="/login" state={{ email }}>
            Log in
          </TextLink>
        </p>
      }
    >
      <div className="flex flex-col items-center gap-4 text-center">
        <span className="grid size-12 place-items-center rounded-full bg-primary/10 text-primary">
          <MailCheckIcon className="size-6" aria-hidden />
        </span>
        {resend.data ? (
          // The same answer whether the account exists or not, on purpose: shown as it is.
          <output className="block text-sm text-muted-foreground">{resend.data.msg}</output>
        ) : (
          <p className="text-sm text-muted-foreground">
            {state?.justSent ? 'We sent a link to ' : 'Send a new verification link to '}
            <span className="font-medium break-all text-foreground">{email}</span>.
            {state?.justSent && ` Open it to verify your account. It works for ${linkLifetime}.`}
          </p>
        )}
        <div className="w-full">
          <FormAlert error={resend.error} />
        </div>
        <Button
          variant={state?.justSent ? 'outline' : 'default'}
          size="lg"
          className="w-full"
          disabled={cooldown > 0 || resend.isPending}
          onClick={() => resend.mutate(email)}
        >
          {cooldown > 0 ? (
            <span className="tabular-nums">Send again in {cooldown}s</span>
          ) : state?.justSent || resend.isSuccess ? (
            'Send the link again'
          ) : (
            'Send a new link'
          )}
        </Button>
        <Button
          variant="link"
          size="sm"
          onClick={() => {
            resend.reset()
            setEmail('')
          }}
        >
          Use a different email
        </Button>
      </div>
    </AuthCard>
  )
}

function AskForEmail({
  onSubmit,
  pending,
  error,
}: {
  onSubmit: (email: string) => void
  pending: boolean
  error: unknown
}) {
  const form = useForm<{ email: string }>({
    resolver: zodResolver(z.object({ email: emailRule })),
    defaultValues: { email: '' },
  })
  return (
    <AuthCard
      title="Verify your email"
      description="Enter your email and we’ll send you a new verification link."
      footer={<TextLink to="/login">Back to log in</TextLink>}
    >
      <form noValidate onSubmit={form.handleSubmit(({ email }) => onSubmit(email))}>
        <FieldGroup>
          <FormAlert error={error} />
          <FormField label="Email" error={form.formState.errors.email?.message}>
            {(control) => <Input {...control} type="email" autoComplete="email" {...form.register('email')} />}
          </FormField>
          <SubmitButton pending={pending}>Send link</SubmitButton>
        </FieldGroup>
      </form>
    </AuthCard>
  )
}
