import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Link, useLocation, useNavigate } from 'react-router'
import { z } from 'zod'
import { FormAlert } from '@/components/form/FormAlert'
import { FormField } from '@/components/form/FormField'
import { PasswordInput } from '@/components/form/PasswordInput'
import { SubmitButton } from '@/components/form/SubmitButton'
import { GoogleSignInButton } from '@/components/GoogleSignInButton'
import { AuthCard } from '@/components/layout/AuthCard'
import { TextLink } from '@/components/layout/TextLink'
import { Button } from '@/components/ui/button'
import { FieldGroup } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { login } from '@/lib/api/auth'
import { ErrorCode } from '@/lib/api/errors'
import { useAuth } from '@/lib/auth/context'
import { applyFieldErrors } from '@/lib/forms/apply-errors'
import { currentPassword, email } from '@/lib/forms/schemas'
import type { TwoFactorLocationState } from './TwoFactorPage'

const schema = z.object({ email, password: currentPassword })
type Values = z.infer<typeof schema>

export type LoginLocationState = { email?: string } | null

export function LoginPage() {
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { email: (location.state as LoginLocationState)?.email ?? '', password: '' },
  })
  const [unmatched, setUnmatched] = useState<Record<string, string>>({})
  const typedEmail = useWatch({ control: form.control, name: 'email' })

  const submit = useMutation({
    mutationFn: async (values: Values) => {
      const res = await login(values)
      if (res.secondFactorRequired && res.challenge) {
        // The challenge goes in router state, never in the URL. ?next= comes along.
        await navigate(
          { pathname: '/login/2fa', search: location.search },
          { state: { challenge: res.challenge, email: values.email } satisfies TwoFactorLocationState },
        )
      } else if (res.accessToken) {
        await signIn(res.accessToken) // GuestOnly then moves on to ?next= or the account
      }
    },
    onError: (error) => setUnmatched(applyFieldErrors(error, form.setError, ['email', 'password'])),
  })

  const { errors } = form.formState
  return (
    <AuthCard
      title="Log in"
      description="Welcome back. Log in to your account."
      footer={
        <p>
          No account yet? <TextLink to="/register">Create one</TextLink>
        </p>
      }
    >
      <GoogleSignInButton next={new URLSearchParams(location.search).get('next')} />
      <form noValidate onSubmit={form.handleSubmit((values) => submit.mutate(values))}>
        <FieldGroup>
          <FormAlert
            error={submit.error}
            unmatchedFieldErrors={unmatched}
            messages={{
              [ErrorCode.INVALID_CREDENTIALS]: 'Email or password is wrong.',
              [ErrorCode.ACCOUNT_LOCKED]: 'This account is locked. Contact the administrator for help.',
              [ErrorCode.ACCOUNT_DISABLED]: (
                <>
                  Verify your email first: open the link we sent when you registered.
                  <Button asChild variant="link" className="h-auto p-0 text-destructive underline">
                    <Link to="/check-email" state={{ email: form.getValues('email') }}>
                      Send a new link
                    </Link>
                  </Button>
                </>
              ),
            }}
          />
          <FormField label="Email" error={errors.email?.message}>
            {(control) => <Input {...control} type="email" autoComplete="username" {...form.register('email')} />}
          </FormField>
          <FormField
            label="Password"
            error={errors.password?.message}
            action={
              <TextLink to="/forgot-password" state={{ email: typedEmail }} className="text-sm font-normal">
                Forgot password?
              </TextLink>
            }
          >
            {(control) => <PasswordInput {...control} autoComplete="current-password" {...form.register('password')} />}
          </FormField>
          <SubmitButton pending={submit.isPending}>Log in</SubmitButton>
        </FieldGroup>
      </form>
    </AuthCard>
  )
}
