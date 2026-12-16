import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { MailIcon } from 'lucide-react'
import { useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { useLocation, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { z } from 'zod'
import { CodeInput } from '@/components/form/CodeInput'
import { FormAlert } from '@/components/form/FormAlert'
import { FormField } from '@/components/form/FormField'
import { PasswordHint } from '@/components/form/PasswordHint'
import { PasswordInput } from '@/components/form/PasswordInput'
import { SubmitButton } from '@/components/form/SubmitButton'
import { AuthCard } from '@/components/layout/AuthCard'
import { TextLink } from '@/components/layout/TextLink'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { FieldGroup } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { requestPasswordReset, resetPassword } from '@/lib/api/auth'
import { ErrorCode, describeError, isApiError } from '@/lib/api/errors'
import { useAuth } from '@/lib/auth/context'
import { applyFieldErrors } from '@/lib/forms/apply-errors'
import { email, emailedCode, newPassword } from '@/lib/forms/schemas'
import { useLifetime } from '@/lib/settings'
import { useCooldown } from '@/lib/use-cooldown'
import type { LoginLocationState } from './LoginPage'

export type ResetPasswordLocationState = { email?: string; notice?: string; justSent?: boolean } | null

const schema = z.object({ email, otp: emailedCode, password: newPassword })
type Values = z.infer<typeof schema>
const FIELDS = ['email', 'otp', 'password'] as const

/** The backend sends a new code at most once a minute. */
const RESEND_AFTER_SECONDS = 60

export function ResetPasswordPage() {
  const navigate = useNavigate()
  const codeLifetime = useLifetime('passwordResetCode')
  const { status, signOut } = useAuth()
  const state = useLocation().state as ResetPasswordLocationState
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { email: state?.email ?? '', otp: '', password: '' },
  })
  const password = useWatch({ control: form.control, name: 'password' })
  const [unmatched, setUnmatched] = useState<Record<string, string>>({})
  const [cooldown, startCooldown] = useCooldown(state?.justSent ? RESEND_AFTER_SECONDS : 0)

  const submit = useMutation({
    mutationFn: resetPassword,
    onSuccess: async (_, { email }) => {
      // A reset ends every session. A logged-in user (setting a first password for a
      // Google account) is logged out here too.
      if (status === 'authenticated') await signOut()
      toast.success('Your password was reset, and every device was logged out. Log in with the new password.')
      void navigate('/login', { replace: true, state: { email } satisfies LoginLocationState })
    },
    onError: (error) => {
      if (isApiError(error, ErrorCode.INVALID_CODE))
        form.setError('otp', {
          type: 'server',
          message: 'This code is wrong or has expired. After 5 wrong tries a code stops working: send a new one.',
        })
      else setUnmatched(applyFieldErrors(error, form.setError, FIELDS))
    },
  })

  const resend = useMutation({
    mutationFn: requestPasswordReset,
    onSuccess: (res) => {
      startCooldown(RESEND_AFTER_SECONDS)
      form.resetField('otp')
      toast.success(res.msg) // the same whether the account exists or not
    },
    onError: (error) => {
      if (isApiError(error, ErrorCode.TOO_MANY_REQUESTS) && error.retryAfter) startCooldown(error.retryAfter)
      toast.error(describeError(error))
    },
  })

  const sendNewCode = async () => {
    if (await form.trigger('email')) resend.mutate(form.getValues('email'))
  }

  const { errors } = form.formState
  return (
    <AuthCard
      title="Choose a new password"
      description={`Enter the 8-digit code from the email and your new password. It works for ${codeLifetime}.`}
      footer={<TextLink to="/login">Back to log in</TextLink>}
    >
      <form
        noValidate
        onSubmit={form.handleSubmit((values) => {
          setUnmatched({})
          submit.mutate(values)
        })}
      >
        <FieldGroup>
          {state?.notice && !submit.error && (
            // The backend's answer as it is: it doesn't say whether the account exists.
            <Alert>
              <MailIcon aria-hidden />
              <AlertDescription>{state.notice}</AlertDescription>
            </Alert>
          )}
          <FormAlert
            error={isApiError(submit.error, ErrorCode.INVALID_CODE) ? null : submit.error}
            unmatchedFieldErrors={unmatched}
          />
          <FormField label="Email" error={errors.email?.message}>
            {(control) => <Input {...control} type="email" autoComplete="username" {...form.register('email')} />}
          </FormField>
          <Controller
            control={form.control}
            name="otp"
            render={({ field }) => (
              <FormField
                label="Code from the email"
                error={errors.otp?.message}
                action={
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    className="h-auto p-0"
                    disabled={cooldown > 0 || resend.isPending}
                    onClick={() => void sendNewCode()}
                  >
                    {cooldown > 0 ? <span className="tabular-nums">New code in {cooldown}s</span> : 'Send a new code'}
                  </Button>
                }
              >
                {(control) => (
                  <CodeInput
                    {...control}
                    length={8}
                    name={field.name}
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    onComplete={() => form.setFocus('password')}
                  />
                )}
              </FormField>
            )}
          />
          <FormField
            label="New password"
            error={errors.password?.message}
            description={<PasswordHint value={password} />}
          >
            {(control) => <PasswordInput {...control} autoComplete="new-password" {...form.register('password')} />}
          </FormField>
          <SubmitButton pending={submit.isPending}>Reset password</SubmitButton>
        </FieldGroup>
      </form>
    </AuthCard>
  )
}
