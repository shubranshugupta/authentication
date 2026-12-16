import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { z } from 'zod'
import { FormAlert } from '@/components/form/FormAlert'
import { FormField } from '@/components/form/FormField'
import { SubmitButton } from '@/components/form/SubmitButton'
import { PageHeader } from '@/components/layout/PageHeader'
import { SettingsCard } from '@/components/layout/SettingsCard'
import { Button } from '@/components/ui/button'
import { FieldGroup } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { updateProfile } from '@/lib/api/users'
import { ME_QUERY_KEY, useAuth } from '@/lib/auth/context'
import { appName } from '@/lib/config'
import { applyFieldErrors } from '@/lib/forms/apply-errors'
import { firstName, lastName } from '@/lib/forms/schemas'

const schema = z.object({ firstName, lastName })
type Values = z.infer<typeof schema>

export function ProfilePage() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    values: { firstName: user?.firstName ?? '', lastName: user?.lastName ?? '' },
  })
  const [unmatched, setUnmatched] = useState<Record<string, string>>({})

  const save = useMutation({
    // An empty lastName removes it.
    mutationFn: (values: Values) => updateProfile(values),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY })
      toast.success('Profile saved.')
    },
    onError: (error) => setUnmatched(applyFieldErrors(error, form.setError, ['firstName', 'lastName'])),
  })

  if (!user) return null
  const { errors, isDirty } = form.formState
  return (
    <>
      <PageHeader title="Profile" description={`Your name, as ${appName()} shows it.`} />
      <div className="space-y-6">
        <form noValidate onSubmit={form.handleSubmit((values) => save.mutate(values))}>
          <SettingsCard
            title="Your name"
            footer={
              <SubmitButton
                pending={save.isPending}
                disabled={!isDirty || save.isPending}
                size="default"
                className="w-auto"
              >
                Save
              </SubmitButton>
            }
          >
            <FieldGroup>
              <FormAlert error={save.error} unmatchedFieldErrors={unmatched} />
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
            </FieldGroup>
          </SettingsCard>
        </form>

        <SettingsCard title="Email" description="You log in with it, and we send codes and security alerts to it.">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-medium break-all">{user.email}</span>
            <Button asChild variant="outline">
              <Link to="/account/email">Change email</Link>
            </Button>
          </div>
        </SettingsCard>
      </div>
    </>
  )
}
