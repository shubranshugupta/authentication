import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ShieldCheckIcon } from 'lucide-react'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { FormAlert } from '@/components/form/FormAlert'
import { FormField } from '@/components/form/FormField'
import { PasswordHint } from '@/components/form/PasswordHint'
import { PasswordInput } from '@/components/form/PasswordInput'
import { SetPasswordFirst } from '@/components/form/SetPasswordFirst'
import { SubmitButton } from '@/components/form/SubmitButton'
import { PageHeader } from '@/components/layout/PageHeader'
import { SettingsCard } from '@/components/layout/SettingsCard'
import { FieldGroup } from '@/components/ui/field'
import { ErrorCode, isApiError } from '@/lib/api/errors'
import { setAccessToken } from '@/lib/api/client'
import { SESSIONS_QUERY_KEY } from '@/lib/api/sessions'
import { changePassword } from '@/lib/api/users'
import { useAuth } from '@/lib/auth/context'
import { applyFieldErrors } from '@/lib/forms/apply-errors'
import { currentPassword, newPassword, passwordsMatch } from '@/lib/forms/schemas'

const schema = z
  .object({ currentPassword, password: newPassword, confirmPassword: z.string() })
  .refine(...passwordsMatch)
type Values = z.infer<typeof schema>

export function SecurityPage() {
  const { user } = useAuth()
  if (!user) return null
  return (
    <>
      <PageHeader title="Security" description="Your password and two-factor authentication." />
      <div className="space-y-6">
        <SettingsCard title="Password" description="Changing it logs out every other device. This one stays logged in.">
          {user.hasPassword ? <ChangePasswordForm /> : <SetPasswordFirst email={user.email} action="change it" />}
        </SettingsCard>
        <SettingsCard title="Two-factor authentication" description="A code from an authenticator app at every login.">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <ShieldCheckIcon className="size-4" aria-hidden /> Setting it up arrives in step 5 of the plan.
          </p>
        </SettingsCard>
      </div>
    </>
  )
}

function ChangePasswordForm() {
  const queryClient = useQueryClient()
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: '', password: '', confirmPassword: '' },
  })
  const password = useWatch({ control: form.control, name: 'password' })
  const [unmatched, setUnmatched] = useState<Record<string, string>>({})

  const submit = useMutation({
    mutationFn: ({ currentPassword, password }: Values) => changePassword({ currentPassword, newPassword: password }),
    onSuccess: async (res) => {
      // The old access token stopped working: without the new one, the next request fails.
      if (res.accessToken) setAccessToken(res.accessToken)
      form.reset()
      await queryClient.invalidateQueries({ queryKey: SESSIONS_QUERY_KEY })
      toast.success('Password changed. Every other device was logged out.')
    },
    onError: (error) => {
      if (isApiError(error, ErrorCode.WRONG_PASSWORD))
        form.setError('currentPassword', { type: 'server', message: 'This isn’t your current password.' })
      else
        setUnmatched(
          applyFieldErrors(error, form.setError, ['currentPassword', 'password'], { newPassword: 'password' }),
        )
    },
  })

  const { errors } = form.formState
  return (
    <form noValidate onSubmit={form.handleSubmit((values) => submit.mutate(values))}>
      <FieldGroup>
        <FormAlert
          error={isApiError(submit.error, ErrorCode.WRONG_PASSWORD) ? null : submit.error}
          unmatchedFieldErrors={unmatched}
        />
        <FormField label="Current password" error={errors.currentPassword?.message}>
          {(control) => (
            <PasswordInput {...control} autoComplete="current-password" {...form.register('currentPassword')} />
          )}
        </FormField>
        <FormField
          label="New password"
          error={errors.password?.message}
          description={<PasswordHint value={password} />}
        >
          {(control) => <PasswordInput {...control} autoComplete="new-password" {...form.register('password')} />}
        </FormField>
        <FormField label="Confirm new password" error={errors.confirmPassword?.message}>
          {(control) => (
            <PasswordInput {...control} autoComplete="new-password" {...form.register('confirmPassword')} />
          )}
        </FormField>
        <div className="flex justify-end">
          <SubmitButton pending={submit.isPending} size="default" className="w-auto">
            Change password
          </SubmitButton>
        </div>
      </FieldGroup>
    </form>
  )
}
