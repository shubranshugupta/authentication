import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useNavigate } from 'react-router'
import { z } from 'zod'
import { FormAlert } from '@/components/form/FormAlert'
import { FormField } from '@/components/form/FormField'
import { PasswordHint } from '@/components/form/PasswordHint'
import { PasswordInput } from '@/components/form/PasswordInput'
import { SubmitButton } from '@/components/form/SubmitButton'
import { Turnstile, type TurnstileHandle } from '@/components/form/Turnstile'
import { GoogleSignInButton } from '@/components/GoogleSignInButton'
import { AuthCard } from '@/components/layout/AuthCard'
import { TextLink } from '@/components/layout/TextLink'
import { FieldGroup } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { register } from '@/lib/api/auth'
import { ErrorCode, isApiError } from '@/lib/api/errors'
import { applyFieldErrors } from '@/lib/forms/apply-errors'
import { email, firstName, lastName, newPassword } from '@/lib/forms/schemas'
import { useSettings } from '@/lib/settings'
import type { CheckEmailLocationState } from './CheckEmailPage'

const schema = z.object({ firstName, lastName, email, password: newPassword })
type Values = z.infer<typeof schema>
const FIELDS = ['firstName', 'lastName', 'email', 'password'] as const

const CAPTCHA_MESSAGES = {
  [ErrorCode.CAPTCHA_FAILED]:
    'The check that you’re a person didn’t pass. Please do it again, then create the account.',
  [ErrorCode.CAPTCHA_UNAVAILABLE]:
    'We can’t do the check that you’re a person right now. Please try again in a minute.',
}

export function RegisterPage() {
  const navigate = useNavigate()
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { firstName: '', lastName: '', email: '', password: '' },
  })
  const password = useWatch({ control: form.control, name: 'password' })
  const [unmatched, setUnmatched] = useState<Record<string, string>>({})
  const settings = useSettings()
  const captcha = settings.data?.captcha ?? null
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const turnstile = useRef<TurnstileHandle>(null)

  const submit = useMutation({
    mutationFn: ({ lastName, ...rest }: Values) =>
      register({
        ...rest,
        ...(lastName ? { lastName } : {}),
        ...(captcha && captchaToken ? { captchaToken } : {}),
      }),
    onSuccess: (_, values) =>
      navigate('/check-email', { state: { email: values.email, justSent: true } satisfies CheckEmailLocationState }),
    onError: (error) => {
      // The backend checks the token before anything else, so after any error it's used up.
      turnstile.current?.reset()
      if (isApiError(error, ErrorCode.USER_ALREADY_EXISTS))
        form.setError('email', { type: 'server', message: 'An account with this email already exists.' })
      else setUnmatched(applyFieldErrors(error, form.setError, FIELDS))
    },
  })

  const { errors } = form.formState
  return (
    <AuthCard
      title="Create an account"
      description="It takes a minute. We’ll email you a link to verify your address."
      footer={
        <p>
          Already have an account? <TextLink to="/login">Log in</TextLink>
        </p>
      }
    >
      <GoogleSignInButton />
      <form noValidate onSubmit={form.handleSubmit((values) => submit.mutate(values))}>
        <FieldGroup>
          <FormAlert
            error={isApiError(submit.error, ErrorCode.USER_ALREADY_EXISTS) ? null : submit.error}
            messages={CAPTCHA_MESSAGES}
            unmatchedFieldErrors={unmatched}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="First name" error={errors.firstName?.message}>
              {(control) => <Input {...control} autoComplete="given-name" {...form.register('firstName')} />}
            </FormField>
            <FormField
              label={
                <>
                  Last name <span className="font-normal text-muted-foreground">(optional)</span>
                </>
              }
              error={errors.lastName?.message}
            >
              {(control) => <Input {...control} autoComplete="family-name" {...form.register('lastName')} />}
            </FormField>
          </div>
          <FormField label="Email" error={errors.email?.message}>
            {(control) => <Input {...control} type="email" autoComplete="email" {...form.register('email')} />}
          </FormField>
          <FormField label="Password" error={errors.password?.message} description={<PasswordHint value={password} />}>
            {(control) => <PasswordInput {...control} autoComplete="new-password" {...form.register('password')} />}
          </FormField>
          {captcha && (
            <Turnstile ref={turnstile} siteKey={captcha.siteKey} action="register" onToken={setCaptchaToken} />
          )}
          <SubmitButton
            pending={submit.isPending}
            // Until the settings say whether there's a CAPTCHA, and then until it's passed.
            disabled={submit.isPending || settings.isPending || (captcha !== null && !captchaToken)}
          >
            Create account
          </SubmitButton>
        </FieldGroup>
      </form>
    </AuthCard>
  )
}
