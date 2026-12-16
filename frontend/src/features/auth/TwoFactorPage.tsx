import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { z } from 'zod'
import { CodeInput } from '@/components/form/CodeInput'
import { FormAlert } from '@/components/form/FormAlert'
import { FormField } from '@/components/form/FormField'
import { SubmitButton } from '@/components/form/SubmitButton'
import { AuthCard } from '@/components/layout/AuthCard'
import { TextLink } from '@/components/layout/TextLink'
import { Button } from '@/components/ui/button'
import { FieldGroup } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { completeLogin } from '@/lib/api/auth'
import { ErrorCode, isApiError } from '@/lib/api/errors'
import { useAuth } from '@/lib/auth/context'
import { appName } from '@/lib/config'
import { appCode, recoveryCode } from '@/lib/forms/schemas'
import type { LoginLocationState } from './LoginPage'

/** From the login page: never in the URL, where it would end up in the history and logs. */
export type TwoFactorLocationState = { challenge?: string; email?: string } | null

export function TwoFactorPage() {
  const location = useLocation()
  const state = location.state as TwoFactorLocationState
  // Opened directly, or the state was lost: there is nothing to complete.
  if (!state?.challenge) return <Navigate to={{ pathname: '/login', search: location.search }} replace />
  return <SecondFactor challenge={state.challenge} email={state.email} />
}

function SecondFactor({ challenge, email }: { challenge: string; email?: string }) {
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [useRecovery, setUseRecovery] = useState(false)

  const submit = useMutation({
    mutationFn: async ({ code }: { code: string; recovery: boolean }) => {
      const res = await completeLogin({ challenge, code })
      if (!res.accessToken) throw new Error('The answer had no access token')
      return res.accessToken
    },
    onSuccess: async (accessToken, { recovery }) => {
      await signIn(accessToken) // GuestOnly then moves on to ?next= or the account
      if (recovery) toast.info('You logged in with a recovery code. It won’t work again.')
    },
    onError: (error) => {
      // Five minutes passed, or the password changed meanwhile: the password step again.
      if (isApiError(error, ErrorCode.TWO_FACTOR_LOGIN_EXPIRED)) {
        toast.error('The login took too long, or the account changed. Log in again.')
        void navigate(
          { pathname: '/login', search: location.search },
          { replace: true, state: { email } satisfies LoginLocationState },
        )
      }
    },
  })

  const switchTo = (recovery: boolean) => {
    submit.reset()
    setUseRecovery(recovery)
  }

  return (
    <AuthCard
      title="Two-factor authentication"
      description={
        useRecovery
          ? 'Type one of the recovery codes you saved when you turned on two-factor authentication. Each works once.'
          : `Open your authenticator app and type the 6-digit code it shows for ${appName()}.`
      }
      footer={<TextLink to={{ pathname: '/login', search: location.search }}>Back to log in</TextLink>}
    >
      <div className="space-y-4">
        {useRecovery ? <RecoveryCodeForm submit={submit} /> : <AppCodeForm submit={submit} />}
        <Button variant="link" className="h-auto w-full p-0" onClick={() => switchTo(!useRecovery)}>
          {useRecovery ? 'Use the code from your app' : 'Lost your phone? Use a recovery code'}
        </Button>
      </div>
    </AuthCard>
  )
}

type Submit = ReturnType<typeof useMutation<string, Error, { code: string; recovery: boolean }>>

const appSchema = z.object({ code: appCode })

function AppCodeForm({ submit }: { submit: Submit }) {
  const form = useForm<z.infer<typeof appSchema>>({ resolver: zodResolver(appSchema), defaultValues: { code: '' } })
  const send = form.handleSubmit(({ code }) =>
    submit.mutate(
      { code, recovery: false },
      {
        onError: (error) => {
          // A wrong code: clear it, ready for the next one the app shows.
          if (isApiError(error, ErrorCode.INVALID_CREDENTIALS)) {
            form.reset()
            form.setFocus('code')
          }
        },
      },
    ),
  )
  useEffect(() => form.setFocus('code'), [form])

  return (
    <form noValidate onSubmit={(event) => void send(event)}>
      <FieldGroup>
        <FormAlert
          error={submit.error}
          messages={{
            [ErrorCode.INVALID_CREDENTIALS]:
              'That code is wrong. Type the code the app shows now, for this account. If it keeps failing, check that your phone’s clock is set automatically.',
          }}
        />
        <Controller
          control={form.control}
          name="code"
          render={({ field, fieldState }) => (
            <FormField label="Code from your app" error={fieldState.error?.message}>
              {(control) => (
                <CodeInput
                  {...control}
                  ref={field.ref}
                  length={6}
                  name={field.name}
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  onComplete={() => void send()}
                  disabled={submit.isPending}
                />
              )}
            </FormField>
          )}
        />
        <SubmitButton pending={submit.isPending}>Log in</SubmitButton>
      </FieldGroup>
    </form>
  )
}

const recoverySchema = z.object({ code: recoveryCode })

function RecoveryCodeForm({ submit }: { submit: Submit }) {
  const form = useForm<z.input<typeof recoverySchema>, unknown, z.output<typeof recoverySchema>>({
    resolver: zodResolver(recoverySchema),
    defaultValues: { code: '' },
  })
  useEffect(() => form.setFocus('code'), [form])

  return (
    <form
      noValidate
      onSubmit={(event) =>
        void form.handleSubmit(({ code }) =>
          submit.mutate(
            { code, recovery: true },
            { onError: (error) => isApiError(error, ErrorCode.INVALID_CREDENTIALS) && form.setFocus('code') },
          ),
        )(event)
      }
    >
      <FieldGroup>
        <FormAlert
          error={submit.error}
          messages={{ [ErrorCode.INVALID_CREDENTIALS]: 'That recovery code is wrong, or was used already.' }}
        />
        <FormField label="Recovery code" error={form.formState.errors.code?.message}>
          {(control) => (
            <Input
              {...control}
              autoComplete="one-time-code"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="abcde-23456"
              className="font-mono"
              {...form.register('code')}
            />
          )}
        </FormField>
        <SubmitButton pending={submit.isPending}>Log in</SubmitButton>
      </FieldGroup>
    </form>
  )
}
