import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { CircleCheckIcon, CircleXIcon } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { z } from 'zod'
import { FormAlert } from '@/components/form/FormAlert'
import { FormField } from '@/components/form/FormField'
import { PasswordHint } from '@/components/form/PasswordHint'
import { PasswordInput } from '@/components/form/PasswordInput'
import { SubmitButton } from '@/components/form/SubmitButton'
import { AuthCard } from '@/components/layout/AuthCard'
import { Button } from '@/components/ui/button'
import { FieldGroup } from '@/components/ui/field'
import { undoEmailChange } from '@/lib/api/auth'
import { ErrorCode, isApiError } from '@/lib/api/errors'
import { useAuth } from '@/lib/auth/context'
import { applyFieldErrors } from '@/lib/forms/apply-errors'
import { newPassword, passwordsMatch } from '@/lib/forms/schemas'
import { useLifetime } from '@/lib/settings'

const schema = z.object({ password: newPassword, confirmPassword: z.string() }).refine(...passwordsMatch)
type Values = z.infer<typeof schema>

/**
 * Opened from the "your email was changed" email, sent to the old address:
 * /undo-email-change?token=... Changes the email back, sets a new password (whoever made
 * the change knew the old one) and logs out every device.
 */
export function UndoEmailChangePage() {
  const [params] = useSearchParams()
  const [token] = useState(() => params.get('token'))
  const navigate = useNavigate()
  const { status, signOut } = useAuth()
  const linkLifetime = useLifetime('emailChangeUndoLink')
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { password: '', confirmPassword: '' } })
  const password = useWatch({ control: form.control, name: 'password' })
  const [unmatched, setUnmatched] = useState<Record<string, string>>({})

  // The token leaves the address bar at once, so it isn't kept in history.
  const cleaned = useRef(false)
  useEffect(() => {
    if (!token || cleaned.current) return
    cleaned.current = true
    void navigate('/undo-email-change', { replace: true })
  }, [token, navigate])

  const submit = useMutation({
    mutationFn: ({ password }: Values) => undoEmailChange({ token: token ?? '', password }),
    // Every device was logged out, this browser too if it was logged in.
    onSuccess: () => (status === 'authenticated' ? signOut() : undefined),
    onError: (error) => setUnmatched(applyFieldErrors(error, form.setError, ['password'])),
  })

  if (!token)
    return (
      <Result
        ok={false}
        title="This link is incomplete"
        text="Open the link in the email again. It was sent to your old address when your email was changed."
      />
    )

  if (submit.isSuccess)
    return (
      <Result
        ok
        title="Your email was changed back"
        text={`${submit.data.msg} Log in with your old email and the new password.`}
      />
    )

  if (isApiError(submit.error, ErrorCode.INVALID_CODE))
    return (
      <Result
        ok={false}
        title="This link has expired or was already used"
        text={`The link works once, for ${linkLifetime} after the change. If you can’t get into your account, reset your password.`}
        action={
          <Button asChild variant="outline" size="lg" className="w-full">
            <Link to="/forgot-password">Reset your password</Link>
          </Button>
        }
      />
    )

  const { errors } = form.formState
  return (
    <AuthCard
      title="Undo the email change"
      description="Your account gets this email address back. Choose a new password: whoever changed your email knew the old one. Every device will be logged out."
    >
      <form noValidate onSubmit={form.handleSubmit((values) => submit.mutate(values))}>
        <FieldGroup>
          <FormAlert error={submit.error} unmatchedFieldErrors={unmatched} />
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
          <SubmitButton pending={submit.isPending}>Change my email back</SubmitButton>
        </FieldGroup>
      </form>
    </AuthCard>
  )
}

function Result({ ok, title, text, action }: { ok: boolean; title: string; text: string; action?: ReactNode }) {
  const Icon = ok ? CircleCheckIcon : CircleXIcon
  return (
    <AuthCard title={title}>
      <div className="flex flex-col items-center gap-4 text-center">
        <Icon
          className={ok ? 'size-10 text-emerald-600 dark:text-emerald-400' : 'size-10 text-destructive'}
          aria-hidden
        />
        <p className="text-sm text-muted-foreground">{text}</p>
        <div className="flex w-full flex-col gap-2">
          <Button asChild size="lg" className="w-full">
            <Link to="/login">Log in</Link>
          </Button>
          {action}
        </div>
      </div>
    </AuthCard>
  )
}
