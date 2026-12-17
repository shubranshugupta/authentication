import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeftIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useLocation, useParams } from 'react-router'
import { toast } from 'sonner'
import { z } from 'zod'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { FormAlert } from '@/components/form/FormAlert'
import { FormField } from '@/components/form/FormField'
import { PasswordInput } from '@/components/form/PasswordInput'
import { SettingsCard } from '@/components/layout/SettingsCard'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { FieldGroup } from '@/components/ui/field'
import { Skeleton } from '@/components/ui/skeleton'
import {
  ADMIN_USERS_QUERY_KEY,
  adminUserKey,
  changeRole,
  disableUserTwoFactor,
  getUser,
  lockUser,
  logOutUser,
  unlockUser,
} from '@/lib/api/admin'
import { ErrorCode, isApiError, type ApiError } from '@/lib/api/errors'
import type { AdminUser } from '@/lib/api/types'
import { useAuth } from '@/lib/auth/context'
import { formatDateTime } from '@/lib/format'
import { useDocumentTitle } from '@/lib/use-document-title'
import { currentPassword } from '@/lib/forms/schemas'
import { fullName } from './full-name'
import { RoleBadge, StatusBadges } from './UserBadges'
import type { UserPageLocationState } from './UsersPage'

type ActionName = 'lock' | 'unlock' | 'logout' | 'promote' | 'demote' | 'disable2fa'

type Action = {
  title: string
  description: string
  button: string
  confirmTitle: string
  destructive?: boolean
  /** The backend refuses it on the admin's own account (409 ADMIN_ACTION_REFUSED). */
  notOnSelf?: boolean
  run: (id: string, password: string) => Promise<AdminUser | unknown>
  done: string
}

const ACTIONS: Record<ActionName, Action> = {
  lock: {
    title: 'Lock the account',
    description: 'Ends their sessions, and refuses their logins and password resets until it’s unlocked.',
    button: 'Lock',
    confirmTitle: 'Lock this account?',
    destructive: true,
    notOnSelf: true,
    run: lockUser,
    done: 'Account locked. Every session ended.',
  },
  unlock: {
    title: 'Unlock the account',
    description: 'They can log in and reset their password again.',
    button: 'Unlock',
    confirmTitle: 'Unlock this account?',
    run: unlockUser,
    done: 'Account unlocked.',
  },
  logout: {
    title: 'Log out everywhere',
    description: 'Ends every session, on every device. They can log in again.',
    button: 'Log out everywhere',
    confirmTitle: 'Log them out everywhere?',
    run: logOutUser,
    done: 'Logged out of every device.',
  },
  promote: {
    title: 'Make admin',
    description: 'Gives them these admin pages and actions, from their next request.',
    button: 'Make admin',
    confirmTitle: 'Make this user an admin?',
    notOnSelf: true,
    run: (id, password) => changeRole(id, 'ADMIN', password),
    done: 'They’re an admin now.',
  },
  demote: {
    title: 'Remove admin',
    description: 'They become a regular user, from their next request.',
    button: 'Remove admin',
    confirmTitle: 'Remove this admin?',
    destructive: true,
    notOnSelf: true,
    run: (id, password) => changeRole(id, 'USER', password),
    done: 'They’re a regular user now.',
  },
  disable2fa: {
    title: 'Turn off two-factor authentication',
    description:
      'For someone who lost both their phone and their recovery codes: their password alone logs in again, and they’re emailed. Check it’s really them asking first.',
    button: 'Turn off',
    confirmTitle: 'Turn off their two-factor authentication?',
    destructive: true,
    notOnSelf: true,
    run: disableUserTwoFactor,
    done: 'Two-factor authentication is off. They were emailed.',
  },
}

/** A user's public id. Anything else can't be one, so isn't asked for. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function UserPage() {
  const { id: param } = useParams()
  const id = param ?? ''
  const valid = UUID.test(id)
  const listSearch = (useLocation().state as UserPageLocationState)?.listSearch ?? ''
  const user = useQuery({ queryKey: adminUserKey(id), queryFn: () => getUser(id), enabled: valid })

  const back = (
    <Button asChild variant="ghost" size="sm" className="-ml-2 mb-4 text-muted-foreground">
      <Link to={{ pathname: '/admin/users', search: listSearch }}>
        <ArrowLeftIcon aria-hidden /> All users
      </Link>
    </Button>
  )

  const notFound =
    !valid || isApiError(user.error, ErrorCode.USER_NOT_FOUND) || isApiError(user.error, ErrorCode.NOT_FOUND)
  if (notFound)
    return (
      <>
        {back}
        <SettingsCard
          title="No such user"
          description={`There’s no user with the ID “${param}”. It may have been deleted.`}
        />
      </>
    )

  if (user.isError)
    return (
      <>
        {back}
        <div className="space-y-3">
          <FormAlert error={user.error} />
          <Button variant="outline" onClick={() => void user.refetch()}>
            Try again
          </Button>
        </div>
      </>
    )

  if (!user.data)
    return (
      <>
        {back}
        <Skeleton className="mb-2 h-8 w-64" />
        <Skeleton className="mb-6 h-5 w-48" />
        <Skeleton className="h-64 w-full" />
      </>
    )

  return (
    <>
      {back}
      <UserDetails user={user.data} />
    </>
  )
}

function UserDetails({ user }: { user: AdminUser }) {
  const { user: me } = useAuth()
  const isMe = me?.id === user.id
  useDocumentTitle(fullName(user))
  const [open, setOpen] = useState<ActionName | null>(null)

  const available: ActionName[] = [
    user.locked ? 'unlock' : 'lock',
    'logout',
    user.role === 'ADMIN' ? 'demote' : 'promote',
    ...(user.twoFactorEnabled ? (['disable2fa'] as const) : []),
  ]

  return (
    <>
      <div className="mb-6 space-y-2">
        <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold">
          {fullName(user)}
          {isMe && <Badge variant="outline">You</Badge>}
        </h1>
        <p className="text-sm break-all text-muted-foreground">{user.email}</p>
        <div className="flex flex-wrap gap-1">
          <RoleBadge role={user.role} />
          <StatusBadges user={user} />
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-[2fr_3fr]">
        <SettingsCard title="Details" className="h-fit">
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
            <Detail term="User ID">{user.id}</Detail>
            <Detail term="Role">{user.role === 'ADMIN' ? 'Admin' : 'User'}</Detail>
            <Detail term="Email verified">{user.emailVerified ? 'Yes' : 'No'}</Detail>
            <Detail term="Locked">{user.locked ? 'Yes' : 'No'}</Detail>
            <Detail term="Two-factor">{user.twoFactorEnabled ? 'On' : 'Off'}</Detail>
            <Detail term="Joined">{formatDateTime(user.createdAt)}</Detail>
            <Detail term="Last changed">{formatDateTime(user.updatedAt)}</Detail>
          </dl>
        </SettingsCard>
        <SettingsCard title="Actions" description="Each one asks for your password.">
          <ul className="divide-y">
            {available.map((name) => {
              const action = ACTIONS[name]
              const refused = isMe && action.notOnSelf
              return (
                <li key={name} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center">
                  <div className="flex-1 space-y-1">
                    <p className="text-sm font-medium">{action.title}</p>
                    <p className="text-sm text-muted-foreground">
                      {refused
                        ? 'You can’t do this to your own account: ask another admin.'
                        : isMe && name === 'logout'
                          ? 'Ends every session, on every device: this one too.'
                          : action.description}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    className={action.destructive ? 'text-destructive' : undefined}
                    disabled={refused}
                    onClick={() => setOpen(name)}
                  >
                    {action.button}
                  </Button>
                </li>
              )
            })}
          </ul>
        </SettingsCard>
      </div>
      {open && <ActionDialog name={open} user={user} isMe={isMe} onClose={() => setOpen(null)} />}
    </>
  )
}

function Detail({ term, children }: { term: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="font-medium tabular-nums">{children}</dd>
    </>
  )
}

const schema = z.object({ password: currentPassword })

function ActionDialog({
  name,
  user,
  isMe,
  onClose,
}: {
  name: ActionName
  user: AdminUser
  isMe: boolean
  onClose: () => void
}) {
  const action = ACTIONS[name]
  const queryClient = useQueryClient()
  const { signOut } = useAuth()
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { password: '' } })

  const submit = useMutation({
    mutationFn: ({ password }: z.infer<typeof schema>) => action.run(user.id, password),
    onSuccess: async (result) => {
      // Logging yourself out everywhere ends this session too.
      if (name === 'logout' && isMe) return signOut()
      if (result && typeof result === 'object' && 'id' in result)
        queryClient.setQueryData(adminUserKey(user.id), result as AdminUser)
      await queryClient.invalidateQueries({ queryKey: ADMIN_USERS_QUERY_KEY })
      toast.success(action.done)
      onClose()
    },
    onError: (error) => {
      // A wrong password is only that: the admin stays logged in.
      if (isApiError(error, ErrorCode.WRONG_PASSWORD))
        form.setError('password', { type: 'server', message: 'This isn’t your password.' }, { shouldFocus: true })
      else if (isApiError(error, ErrorCode.ACCESS_DENIED) || isApiError(error, ErrorCode.USER_NOT_FOUND)) {
        // No longer an admin (the query client handles it), or the user was deleted.
        onClose()
        void queryClient.invalidateQueries({ queryKey: ADMIN_USERS_QUERY_KEY })
      }
    },
  })
  const send = () => void form.handleSubmit((values) => submit.mutate(values))()
  const shown = isApiError(submit.error, ErrorCode.WRONG_PASSWORD) ? null : submit.error

  return (
    <ConfirmDialog
      open
      onOpenChange={(next) => !next && onClose()}
      title={action.confirmTitle}
      description={
        <>
          <span className="font-medium text-foreground">{fullName(user)}</span> ({user.email}).{' '}
          {isMe && name === 'logout' ? 'This logs you out too.' : action.description}
        </>
      }
      confirmLabel={action.button}
      destructive={action.destructive}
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
          <FormAlert
            error={shown}
            // "Admins can't do this to themselves." or the AUTH_ADMIN_EMAILS reason.
            messages={{ [ErrorCode.ADMIN_ACTION_REFUSED]: (submit.error as ApiError | null)?.detail }}
          />
          <FormField label="Your password" error={form.formState.errors.password?.message}>
            {(control) => <PasswordInput {...control} autoComplete="current-password" {...form.register('password')} />}
          </FormField>
          <button type="submit" hidden aria-label={action.button} />
        </FieldGroup>
      </form>
    </ConfirmDialog>
  )
}
