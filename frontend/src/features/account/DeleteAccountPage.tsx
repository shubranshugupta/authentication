import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { MailIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { CodeInput } from '@/components/form/CodeInput'
import { FormAlert } from '@/components/form/FormAlert'
import { FormField } from '@/components/form/FormField'
import { PasswordInput } from '@/components/form/PasswordInput'
import { SetPasswordFirst } from '@/components/form/SetPasswordFirst'
import { PageHeader } from '@/components/layout/PageHeader'
import { SettingsCard } from '@/components/layout/SettingsCard'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { FieldGroup } from '@/components/ui/field'
import { describeError, ErrorCode, isApiError, type ApiError } from '@/lib/api/errors'
import { confirmDeletion, requestDeletion } from '@/lib/api/users'
import { useAuth } from '@/lib/auth/context'
import { currentPassword, emailedCode } from '@/lib/forms/schemas'
import { useLifetime } from '@/lib/settings'

const schema = z.object({ otp: emailedCode, password: currentPassword })
type Values = z.infer<typeof schema>

export function DeleteAccountPage() {
  const { user, signOut } = useAuth()
  const codeLifetime = useLifetime('accountDeletionCode')
  const [open, setOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { otp: '', password: '' } })

  const sendCode = useMutation({
    mutationFn: requestDeletion,
    onSuccess: () => {
      setNotice(null)
      setOpen(true)
    },
    onError: (error) => {
      // A code was sent less than a minute ago: it still works.
      if (isApiError(error, ErrorCode.TOKEN_ALREADY_EXISTS)) {
        setNotice('A code was sent less than a minute ago. Use that one.')
        setOpen(true)
      } else toast.error(describeError(error))
    },
  })

  const remove = useMutation({
    mutationFn: confirmDeletion,
    // The backend ended the session: forget it here, tell the other tabs, and say goodbye.
    onSuccess: () => signOut({ to: '/goodbye' }),
  })

  if (!user) return null
  const { errors } = form.formState
  return (
    <>
      <PageHeader title="Danger zone" description="Things that can’t be undone." />
      <SettingsCard
        danger
        title="Delete your account"
        description="Your account, its sessions and its two-factor settings are deleted for good. You can register again later with the same email, as a new account."
        footer={
          user.hasPassword && (
            <Button variant="destructive" onClick={() => sendCode.mutate()} disabled={sendCode.isPending}>
              <Trash2Icon aria-hidden /> Delete my account
            </Button>
          )
        }
      >
        {user.hasPassword ? (
          <p className="text-sm text-muted-foreground">
            We’ll email an 8-digit code to <span className="font-medium text-foreground">{user.email}</span>. You then
            type it with your password to confirm.
          </p>
        ) : (
          <SetPasswordFirst email={user.email} action="delete your account" />
        )}
      </SettingsCard>

      <ConfirmDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) {
            form.reset()
            remove.reset()
          }
        }}
        title="Delete your account?"
        description="This can’t be undone. Type the code from the email and your password."
        confirmLabel="Delete account"
        destructive
        pending={remove.isPending}
        onConfirm={() => void form.handleSubmit((values) => remove.mutate(values))()}
      >
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            void form.handleSubmit((values) => remove.mutate(values))()
          }}
        >
          <FieldGroup>
            <Alert>
              <MailIcon aria-hidden />
              <AlertDescription>
                {notice ?? `We sent the code to ${user.email}. It works for ${codeLifetime}.`}
              </AlertDescription>
            </Alert>
            <FormAlert
              error={remove.error}
              // "The code or the password is wrong, or the code has expired."
              messages={{ [ErrorCode.INVALID_CODE]: (remove.error as ApiError | null)?.detail }}
            />
            <Controller
              control={form.control}
              name="otp"
              render={({ field }) => (
                <FormField label="Code from the email" error={errors.otp?.message}>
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
            <FormField label="Password" error={errors.password?.message}>
              {(control) => (
                <PasswordInput {...control} autoComplete="current-password" {...form.register('password')} />
              )}
            </FormField>
            {/* Enter in a field submits; the dialog's button does the same. */}
            <button type="submit" hidden aria-label="Delete account" />
          </FieldGroup>
        </form>
      </ConfirmDialog>
    </>
  )
}
