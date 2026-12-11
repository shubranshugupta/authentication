import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CopyIcon, KeyRoundIcon, ShieldCheckIcon, ShieldOffIcon, TriangleAlertIcon } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { CodeInput } from '@/components/form/CodeInput'
import { FormAlert } from '@/components/form/FormAlert'
import { FormField } from '@/components/form/FormField'
import { PasswordInput } from '@/components/form/PasswordInput'
import { SubmitButton } from '@/components/form/SubmitButton'
import { SettingsCard } from '@/components/layout/SettingsCard'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { FieldGroup } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { ErrorCode, isApiError } from '@/lib/api/errors'
import {
  TWO_FACTOR_QUERY_KEY,
  disableTwoFactor,
  enableTwoFactor,
  getTwoFactorStatus,
  renewRecoveryCodes,
  setUpTwoFactor,
} from '@/lib/api/two-factor'
import type { TotpSetup } from '@/lib/api/types'
import { useAuth } from '@/lib/auth/context'
import { appCode, appOrRecoveryCode, currentPassword } from '@/lib/forms/schemas'
import { RecoveryCodes } from './RecoveryCodes'

const RECOVERY_CODES = 10
const FEW_RECOVERY_CODES = 3
const WRONG_APP_CODE =
  'That code is wrong. Type the code the app shows now. If it keeps failing, check that your phone’s clock is set automatically.'

/** Turning it on goes password → QR code and first code → recovery codes, inside the card. */
type Step =
  { name: 'status' } | { name: 'password' } | { name: 'scan'; setup: TotpSetup } | { name: 'codes'; codes: string[] }

export function TwoFactorCard() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const status = useQuery({ queryKey: TWO_FACTOR_QUERY_KEY, queryFn: getTwoFactorStatus })
  const [step, setStep] = useState<Step>({ name: 'status' })
  const [dialog, setDialog] = useState<'disable' | 'renew' | null>(null)

  const refresh = () => void queryClient.invalidateQueries({ queryKey: TWO_FACTOR_QUERY_KEY })
  /** The state changed elsewhere, e.g. in another tab: show it as it is now. */
  const startOver = (message: string) => {
    toast.info(message)
    setStep({ name: 'status' })
    setDialog(null)
    refresh()
  }

  if (!user) return null
  const enabled = status.data?.enabled ?? false
  const showStatus = step.name === 'status'

  let body
  if (step.name === 'password')
    body = (
      <PasswordStep
        onCancel={() => setStep({ name: 'status' })}
        onSetUp={(setup) => setStep({ name: 'scan', setup })}
        onAlreadyOn={() => startOver('Two-factor authentication is on already.')}
      />
    )
  else if (step.name === 'scan')
    body = (
      <ScanStep
        setup={step.setup}
        onCancel={() => setStep({ name: 'status' })}
        onEnabled={(codes) => {
          setStep({ name: 'codes', codes })
          refresh()
          toast.success('Two-factor authentication is on.')
        }}
        onNotSetUp={() => startOver('That setup ended, maybe in another tab. Start again.')}
      />
    )
  else if (step.name === 'codes')
    body = <RecoveryCodes codes={step.codes} email={user.email} onDone={() => setStep({ name: 'status' })} />
  else if (status.isPending) body = <Skeleton className="h-5 w-3/4" />
  else if (status.isError)
    body = (
      <div className="space-y-3">
        <FormAlert error={status.error} />
        <Button variant="outline" onClick={() => void status.refetch()}>
          Try again
        </Button>
      </div>
    )
  else if (enabled) body = <EnabledStatus left={status.data.recoveryCodesLeft} />
  // The Password card above already links to setting one: no second link here.
  else if (!user.hasPassword)
    body = (
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <ShieldOffIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
        Off. Turning it on needs your password, and your account has none yet: set one first, above.
      </p>
    )
  else
    body = (
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <ShieldOffIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
        Off. Turn it on, and every login asks for a code from an app such as Google Authenticator, Authy or 1Password,
        after your password.
      </p>
    )

  const footer =
    showStatus && status.isSuccess && (enabled || user.hasPassword) ? (
      enabled ? (
        <>
          <Button variant="outline" onClick={() => setDialog('renew')}>
            <KeyRoundIcon aria-hidden /> New recovery codes
          </Button>
          <Button variant="outline" className="text-destructive" onClick={() => setDialog('disable')}>
            Turn off
          </Button>
        </>
      ) : (
        <Button onClick={() => setStep({ name: 'password' })}>
          <ShieldCheckIcon aria-hidden /> Turn on
        </Button>
      )
    ) : null

  return (
    <>
      <SettingsCard
        title={
          <span className="flex items-center gap-2">
            Two-factor authentication
            {status.isSuccess && <Badge variant={enabled ? 'default' : 'secondary'}>{enabled ? 'On' : 'Off'}</Badge>}
          </span>
        }
        description="A code from an authenticator app at every login, so a stolen password isn’t enough."
        footer={footer}
      >
        {body}
      </SettingsCard>
      {dialog && (
        <CodeAndPasswordDialog
          kind={dialog}
          onClose={() => setDialog(null)}
          onDisabled={() => {
            setDialog(null)
            refresh()
            toast.success('Two-factor authentication is off.')
          }}
          onRenewed={(codes) => {
            setDialog(null)
            setStep({ name: 'codes', codes })
            refresh()
          }}
          onNotEnabled={() => startOver('Two-factor authentication is off already.')}
        />
      )}
    </>
  )
}

function EnabledStatus({ left }: { left: number }) {
  return (
    <div className="space-y-3 text-sm">
      <p className="flex items-start gap-2 text-muted-foreground">
        <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        On. Every login asks for a code from your authenticator app.
      </p>
      {left <= FEW_RECOVERY_CODES ? (
        <Alert>
          <TriangleAlertIcon aria-hidden />
          <AlertDescription>
            {left === 0
              ? 'You have no recovery codes left. Get new ones, or losing your phone locks you out.'
              : `Only ${left} of ${RECOVERY_CODES} recovery codes left. Get new ones before you run out.`}
          </AlertDescription>
        </Alert>
      ) : (
        <p className="text-muted-foreground">
          {left} of {RECOVERY_CODES} recovery codes left.
        </p>
      )}
    </div>
  )
}

const passwordSchema = z.object({ currentPassword })

function PasswordStep({
  onCancel,
  onSetUp,
  onAlreadyOn,
}: {
  onCancel: () => void
  onSetUp: (setup: TotpSetup) => void
  onAlreadyOn: () => void
}) {
  const form = useForm<z.infer<typeof passwordSchema>>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { currentPassword: '' },
  })
  const submit = useMutation({
    mutationFn: ({ currentPassword }: z.infer<typeof passwordSchema>) => setUpTwoFactor(currentPassword),
    onSuccess: onSetUp,
    onError: (error) => {
      if (isApiError(error, ErrorCode.WRONG_PASSWORD))
        form.setError(
          'currentPassword',
          { type: 'server', message: 'This isn’t your password.' },
          { shouldFocus: true },
        )
      else if (isApiError(error, ErrorCode.TWO_FACTOR_ALREADY_ENABLED)) onAlreadyOn()
    },
  })
  useEffect(() => form.setFocus('currentPassword'), [form])

  const shown = isApiError(submit.error, ErrorCode.WRONG_PASSWORD) ? null : submit.error
  return (
    <form noValidate onSubmit={form.handleSubmit((values) => submit.mutate(values))}>
      <FieldGroup>
        <FormAlert error={shown} />
        <FormField
          label="Password"
          description="To start, confirm it’s you."
          error={form.formState.errors.currentPassword?.message}
        >
          {(control) => (
            <PasswordInput {...control} autoComplete="current-password" {...form.register('currentPassword')} />
          )}
        </FormField>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <SubmitButton pending={submit.isPending} size="default" className="w-auto">
            Continue
          </SubmitButton>
        </div>
      </FieldGroup>
    </form>
  )
}

const codeSchema = z.object({ code: appCode })

/** The secret in groups of four, as most apps show it: easier to type. */
const groupsOfFour = (secret: string) => secret.match(/.{1,4}/g)?.join(' ') ?? secret

function ScanStep({
  setup,
  onCancel,
  onEnabled,
  onNotSetUp,
}: {
  setup: TotpSetup
  onCancel: () => void
  onEnabled: (codes: string[]) => void
  onNotSetUp: () => void
}) {
  const form = useForm<z.infer<typeof codeSchema>>({ resolver: zodResolver(codeSchema), defaultValues: { code: '' } })
  const submit = useMutation({
    mutationFn: ({ code }: z.infer<typeof codeSchema>) => enableTwoFactor(code),
    onSuccess: ({ recoveryCodes }) => onEnabled(recoveryCodes),
    onError: (error) => {
      if (isApiError(error, ErrorCode.INVALID_CODE)) {
        form.reset()
        form.setError('code', { type: 'server', message: WRONG_APP_CODE }, { shouldFocus: true })
      } else if (isApiError(error, ErrorCode.TWO_FACTOR_NOT_SET_UP)) onNotSetUp()
    },
  })
  const send = form.handleSubmit((values) => submit.mutate(values))

  const copyKey = async () => {
    try {
      await navigator.clipboard.writeText(setup.secret)
      toast.success('Key copied.')
    } catch {
      toast.error('Couldn’t copy the key. Type it instead.')
    }
  }

  const shown = isApiError(submit.error, ErrorCode.INVALID_CODE) ? null : submit.error
  return (
    <form noValidate onSubmit={(event) => void send(event)}>
      <FieldGroup>
        <section aria-labelledby="scan-title" className="space-y-3">
          <h3 id="scan-title" className="text-sm font-medium">
            1. Scan this QR code with your authenticator app
          </h3>
          <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
            {/* Dark modules on white in both themes: apps can't read a light-on-dark code. */}
            <div className="shrink-0 rounded-lg border bg-white p-3">
              <QRCodeSVG
                value={setup.otpauthUri}
                size={160}
                marginSize={0}
                title="QR code for your authenticator app"
              />
            </div>
            <div className="min-w-0 space-y-2 text-sm">
              <p className="text-muted-foreground">Can’t scan it? Add the account by hand, with this key:</p>
              <p className="font-mono text-base tabular-nums" aria-label="Setup key">
                {groupsOfFour(setup.secret)}
              </p>
              <Button type="button" variant="outline" size="sm" onClick={() => void copyKey()}>
                <CopyIcon aria-hidden /> Copy key
              </Button>
            </div>
          </div>
        </section>
        <FormAlert error={shown} />
        <Controller
          control={form.control}
          name="code"
          render={({ field, fieldState }) => (
            <FormField label="2. Type the 6-digit code the app shows" error={fieldState.error?.message}>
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
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onCancel} disabled={submit.isPending}>
            Cancel
          </Button>
          <SubmitButton pending={submit.isPending} size="default" className="w-auto">
            Turn on
          </SubmitButton>
        </div>
      </FieldGroup>
    </form>
  )
}

const dialogSchema = z.object({ currentPassword, code: appOrRecoveryCode })

/** Turning it off and new recovery codes both need the password and a code. */
function CodeAndPasswordDialog({
  kind,
  onClose,
  onDisabled,
  onRenewed,
  onNotEnabled,
}: {
  kind: 'disable' | 'renew'
  onClose: () => void
  onDisabled: () => void
  onRenewed: (codes: string[]) => void
  onNotEnabled: () => void
}) {
  const form = useForm<z.input<typeof dialogSchema>, unknown, z.output<typeof dialogSchema>>({
    resolver: zodResolver(dialogSchema),
    defaultValues: { currentPassword: '', code: '' },
  })
  const submit = useMutation({
    mutationFn: async (values: z.output<typeof dialogSchema>) =>
      kind === 'renew' ? (await renewRecoveryCodes(values)).recoveryCodes : (await disableTwoFactor(values), null),
    onSuccess: (codes) => (codes ? onRenewed(codes) : onDisabled()),
    onError: (error) => {
      if (isApiError(error, ErrorCode.WRONG_PASSWORD))
        form.setError(
          'currentPassword',
          { type: 'server', message: 'This isn’t your password.' },
          { shouldFocus: true },
        )
      else if (isApiError(error, ErrorCode.INVALID_CODE))
        form.setError(
          'code',
          { type: 'server', message: 'That code is wrong, or the recovery code was used already.' },
          { shouldFocus: true },
        )
      else if (isApiError(error, ErrorCode.TWO_FACTOR_NOT_ENABLED)) onNotEnabled()
    },
  })
  const send = () => void form.handleSubmit((values) => submit.mutate(values))()
  const { errors } = form.formState
  // Those two are shown on their fields.
  const onField = isApiError(submit.error, ErrorCode.WRONG_PASSWORD) || isApiError(submit.error, ErrorCode.INVALID_CODE)
  const shown = onField ? null : submit.error

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={kind === 'renew' ? 'Get new recovery codes?' : 'Turn off two-factor authentication?'}
      description={
        kind === 'renew'
          ? 'Your current recovery codes stop working. Confirm with your password and a code.'
          : 'Logins then need only your password. Confirm with your password and a code.'
      }
      confirmLabel={kind === 'renew' ? 'Get new codes' : 'Turn off'}
      destructive={kind === 'disable'}
      pending={submit.isPending}
      onConfirm={send}
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          send()
        }}
      >
        <FieldGroup>
          <FormAlert error={shown} />
          <FormField label="Password" error={errors.currentPassword?.message}>
            {(control) => (
              <PasswordInput {...control} autoComplete="current-password" {...form.register('currentPassword')} />
            )}
          </FormField>
          <FormField
            label="Code from your app"
            description="Or one of your recovery codes."
            error={errors.code?.message}
          >
            {(control) => (
              <Input
                {...control}
                autoComplete="one-time-code"
                autoCapitalize="none"
                spellCheck={false}
                className="font-mono"
                {...form.register('code')}
              />
            )}
          </FormField>
          <button type="submit" hidden aria-label={kind === 'renew' ? 'Get new codes' : 'Turn off'} />
        </FieldGroup>
      </form>
    </ConfirmDialog>
  )
}
