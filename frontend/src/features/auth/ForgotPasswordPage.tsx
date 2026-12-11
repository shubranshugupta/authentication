import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useLocation, useNavigate } from 'react-router'
import { z } from 'zod'
import { FormAlert } from '@/components/form/FormAlert'
import { FormField } from '@/components/form/FormField'
import { SubmitButton } from '@/components/form/SubmitButton'
import { AuthCard } from '@/components/layout/AuthCard'
import { TextLink } from '@/components/layout/TextLink'
import { FieldGroup } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { requestPasswordReset } from '@/lib/api/auth'
import { useAuth } from '@/lib/auth/context'
import { applyFieldErrors } from '@/lib/forms/apply-errors'
import { email } from '@/lib/forms/schemas'
import type { ResetPasswordLocationState } from './ResetPasswordPage'

const schema = z.object({ email })
type Values = z.infer<typeof schema>

export function ForgotPasswordPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const given = (useLocation().state as { email?: string } | null)?.email ?? user?.email ?? ''
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email: given } })
  const [unmatched, setUnmatched] = useState<Record<string, string>>({})

  const submit = useMutation({
    mutationFn: ({ email }: Values) => requestPasswordReset(email),
    onSuccess: (res, { email }) =>
      navigate('/reset-password', {
        state: { email, notice: res.msg, justSent: true } satisfies ResetPasswordLocationState,
      }),
    onError: (error) => setUnmatched(applyFieldErrors(error, form.setError, ['email'])),
  })

  return (
    <AuthCard
      title="Forgot your password?"
      description="Enter your email and we’ll send you an 8-digit code to choose a new password."
      footer={
        <p>
          Remembered it? <TextLink to="/login">Log in</TextLink>
        </p>
      }
    >
      <form noValidate onSubmit={form.handleSubmit((values) => submit.mutate(values))}>
        <FieldGroup>
          <FormAlert error={submit.error} unmatchedFieldErrors={unmatched} />
          <FormField label="Email" error={form.formState.errors.email?.message}>
            {(control) => <Input {...control} type="email" autoComplete="username" {...form.register('email')} />}
          </FormField>
          <SubmitButton pending={submit.isPending}>Send code</SubmitButton>
        </FieldGroup>
      </form>
    </AuthCard>
  )
}
