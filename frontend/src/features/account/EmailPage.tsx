import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { MailIcon } from 'lucide-react'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { CodeInput } from '@/components/form/CodeInput'
import { FormAlert } from '@/components/form/FormAlert'
import { FormField } from '@/components/form/FormField'
import { PasswordInput } from '@/components/form/PasswordInput'
import { SetPasswordFirst } from '@/components/form/SetPasswordFirst'
import { SubmitButton } from '@/components/form/SubmitButton'
import { PageHeader } from '@/components/layout/PageHeader'
import { SettingsCard } from '@/components/layout/SettingsCard'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { FieldGroup } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { ErrorCode, isApiError, type ApiError } from '@/lib/api/errors'
import { confirmEmailChange, requestEmailChange } from '@/lib/api/users'
import { ME_QUERY_KEY, useAuth } from '@/lib/auth/context'
import { applyFieldErrors } from '@/lib/forms/apply-errors'
import { currentPassword, email, emailedCode } from '@/lib/forms/schemas'
import { useLifetime } from '@/lib/settings'

/** Where the change is: asking for the new address, or waiting for the code sent to it. */
type Step = { name: 'request' } | { name: 'confirm'; newEmail: string; notice?: string }

export function EmailPage() {
  const { user } = useAuth()
  const [step, setStep] = useState<Step>({ name: 'request' })
  const undoLifetime = useLifetime('emailChangeUndoLink')
  if (!user) return null
  return (
    <>
      <PageHeader title="Email" description="The address you log in with." />
      <SettingsCard
        title="Change your email"
        description={
          <>
            Now: <span className="font-medium break-all text-foreground">{user.email}</span>. We’ll send a code to the
            new address. Your old address gets a link to undo the change for {undoLifetime}.
          </>
        }
      >
        {!user.hasPassword ? (
          <SetPasswordFirst email={user.email} action="change your email" />
        ) : step.name === 'request' ? (
          <RequestForm onSent={(newEmail, notice) => setStep({ name: 'confirm', newEmail, notice })} />
        ) : (
          <ConfirmForm
            newEmail={step.newEmail}
            notice={step.notice}
            onBack={() => setStep({ name: 'request' })}
            onDone={() => setStep({ name: 'request' })}
          />
        )}
      </SettingsCard>
    </>
  )
}

const requestSchema = z.object({ newEmail: email, currentPassword })
type RequestValues = z.infer<typeof requestSchema>

function RequestForm({ onSent }: { onSent: (newEmail: string, notice?: string) => void }) {
  const form = useForm<RequestValues>({
    resolver: zodResolver(requestSchema),
    defaultValues: { newEmail: '', currentPassword: '' },
  })
  const [unmatched, setUnmatched] = useState<Record<string, string>>({})

  const submit = useMutation({
    mutationFn: requestEmailChange,
    onSuccess: (_, { newEmail }) => onSent(newEmail),
    onError: (error, { newEmail }) => {
      if (isApiError(error, ErrorCode.WRONG_PASSWORD))
        form.setError('currentPassword', { type: 'server', message: 'This isn’t your current password.' })
      else if (isApiError(error, ErrorCode.USER_ALREADY_EXISTS))
        form.setError('newEmail', { type: 'server', message: 'Another account uses this email.' })
      // A code was sent less than a minute ago: it still works, so go on to typing it.
      else if (isApiError(error, ErrorCode.TOKEN_ALREADY_EXISTS))
        onSent(newEmail, 'A code was sent to this address less than a minute ago. Use that one.')
      else setUnmatched(applyFieldErrors(error, form.setError, ['newEmail', 'currentPassword']))
    },
  })

  const handled = [ErrorCode.WRONG_PASSWORD, ErrorCode.USER_ALREADY_EXISTS, ErrorCode.TOKEN_ALREADY_EXISTS] as string[]
  const { errors } = form.formState
  return (
    <form noValidate onSubmit={form.handleSubmit((values) => submit.mutate(values))}>
      <FieldGroup>
        <FormAlert
          error={isApiError(submit.error) && handled.includes(submit.error.code) ? null : submit.error}
          unmatchedFieldErrors={unmatched}
          messages={{
            // "This is already your email", or the last change can still be undone.
            [ErrorCode.EMAIL_CHANGE_REFUSED]: (submit.error as ApiError | null)?.detail,
          }}
        />
        <FormField label="New email" error={errors.newEmail?.message}>
          {(control) => <Input {...control} type="email" autoComplete="email" {...form.register('newEmail')} />}
        </FormField>
        <FormField label="Current password" error={errors.currentPassword?.message}>
          {(control) => (
            <PasswordInput {...control} autoComplete="current-password" {...form.register('currentPassword')} />
          )}
        </FormField>
        <div className="flex justify-end">
          <SubmitButton pending={submit.isPending} size="default" className="w-auto">
            Send code
          </SubmitButton>
        </div>
      </FieldGroup>
    </form>
  )
}

const confirmSchema = z.object({ otp: emailedCode })
type ConfirmValues = z.infer<typeof confirmSchema>

function ConfirmForm({
  newEmail,
  notice,
  onBack,
  onDone,
}: {
  newEmail: string
  notice?: string
  onBack: () => void
  onDone: () => void
}) {
  const queryClient = useQueryClient()
  const codeLifetime = useLifetime('emailChangeCode')
  const undoLifetime = useLifetime('emailChangeUndoLink')
  const form = useForm<ConfirmValues>({ resolver: zodResolver(confirmSchema), defaultValues: { otp: '' } })

  const submit = useMutation({
    mutationFn: ({ otp }: ConfirmValues) => confirmEmailChange(otp),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY })
      toast.success(`Email changed. Your old address got a link to undo it, valid for ${undoLifetime}.`)
      onDone()
    },
    onError: (error) => {
      if (isApiError(error, ErrorCode.INVALID_CODE))
        form.setError('otp', {
          type: 'server',
          message: 'This code is wrong or has expired. After 5 wrong tries a code stops working: ask for a new one.',
        })
    },
  })
  const send = form.handleSubmit((values) => submit.mutate(values))

  return (
    <form noValidate onSubmit={send}>
      <FieldGroup>
        <Alert>
          <MailIcon aria-hidden />
          <AlertDescription>
            {notice ?? (
              <>
                We sent an 8-digit code to <span className="font-medium break-all text-foreground">{newEmail}</span>. It
                works for {codeLifetime}.
              </>
            )}
          </AlertDescription>
        </Alert>
        <FormAlert
          error={isApiError(submit.error, ErrorCode.INVALID_CODE) ? null : submit.error}
          messages={{ [ErrorCode.USER_ALREADY_EXISTS]: 'Another account took this email meanwhile.' }}
        />
        <Controller
          control={form.control}
          name="otp"
          render={({ field }) => (
            <FormField label="Code from the email" error={form.formState.errors.otp?.message}>
              {(control) => (
                <CodeInput
                  {...control}
                  length={8}
                  name={field.name}
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  // The code is all this step needs: send it as soon as it's complete.
                  onComplete={() => void send()}
                  disabled={submit.isPending}
                />
              )}
            </FormField>
          )}
        />
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onBack} disabled={submit.isPending}>
            Use a different address
          </Button>
          <SubmitButton pending={submit.isPending} size="default" className="w-auto">
            Change email
          </SubmitButton>
        </div>
      </FieldGroup>
    </form>
  )
}
