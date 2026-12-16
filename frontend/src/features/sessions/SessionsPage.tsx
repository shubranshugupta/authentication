import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleHelpIcon, LogOutIcon, MonitorIcon, SmartphoneIcon } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { FormAlert } from '@/components/form/FormAlert'
import { PageHeader } from '@/components/layout/PageHeader'
import { SettingsCard } from '@/components/layout/SettingsCard'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { describeError, ErrorCode, isApiError } from '@/lib/api/errors'
import { SESSIONS_QUERY_KEY, endAllSessions, endSession, listSessions } from '@/lib/api/sessions'
import type { Session } from '@/lib/api/types'
import { useAuth } from '@/lib/auth/context'
import { formatDateTime, formatRelative } from '@/lib/format'
import { useLifetime } from '@/lib/settings'
import { describeDevice } from '@/lib/user-agent'

const ICONS = { desktop: MonitorIcon, mobile: SmartphoneIcon, unknown: CircleHelpIcon }

/** This device first, then the most recently used. */
function byRelevance(a: Session, b: Session) {
  if (a.current !== b.current) return a.current ? -1 : 1
  return b.lastUsedAt.localeCompare(a.lastUsedAt)
}

export function SessionsPage() {
  const { signOut } = useAuth()
  const queryClient = useQueryClient()
  const idle = useLifetime('sessionIdle')
  const max = useLifetime('sessionMax')
  const sessions = useQuery({ queryKey: SESSIONS_QUERY_KEY, queryFn: listSessions })
  const [ending, setEnding] = useState<Session | null>(null)
  const [endingAll, setEndingAll] = useState(false)

  const end = useMutation({
    mutationFn: (session: Session) => endSession(session.id),
    onSuccess: async (_, session) => {
      setEnding(null)
      // This device's session: the user is logged out here.
      if (session.current) return signOut()
      toast.success(`${describeDevice(session.device).label} was logged out.`)
      await queryClient.invalidateQueries({ queryKey: SESSIONS_QUERY_KEY })
    },
    onError: async (error) => {
      // Ended meanwhile (it expired, or was ended elsewhere): the list was out of date.
      if (isApiError(error, ErrorCode.SESSION_NOT_FOUND)) {
        setEnding(null)
        await queryClient.invalidateQueries({ queryKey: SESSIONS_QUERY_KEY })
      }
    },
  })

  // Ends this session too: logging out here then goes to login.
  const endAll = useMutation({ mutationFn: endAllSessions, onSuccess: () => signOut() })

  const list = [...(sessions.data ?? [])].sort(byRelevance)
  return (
    <>
      <PageHeader
        title="Sessions"
        description="The devices where you’re logged in. Log out of any you don’t recognise."
      />
      <SettingsCard
        title="Where you’re logged in"
        description={`A session ends after ${idle} without use, or ${max} after logging in.`}
        footer={
          <Button variant="outline" onClick={() => setEndingAll(true)} disabled={!sessions.data}>
            <LogOutIcon aria-hidden /> Log out everywhere
          </Button>
        }
      >
        {sessions.isPending ? (
          <SessionSkeletons />
        ) : sessions.isError ? (
          <Alert variant="destructive">
            <AlertDescription>
              {describeError(sessions.error)}
              <Button variant="outline" size="sm" className="mt-2 w-fit" onClick={() => void sessions.refetch()}>
                Try again
              </Button>
            </AlertDescription>
          </Alert>
        ) : (
          <ul className="divide-y" aria-label="Your sessions">
            {list.map((session) => (
              <SessionRow key={session.id} session={session} onEnd={() => setEnding(session)} />
            ))}
          </ul>
        )}
      </SettingsCard>

      <ConfirmDialog
        open={ending !== null}
        onOpenChange={(open) => {
          if (!open) {
            setEnding(null)
            end.reset()
          }
        }}
        title={ending?.current ? 'Log out of this device?' : `Log out ${describeDevice(ending?.device ?? null).label}?`}
        description={
          ending?.current
            ? 'You’ll go to the login page.'
            : 'That device will have to log in again. If you don’t recognise it, change your password too.'
        }
        confirmLabel="Log out"
        pending={end.isPending}
        onConfirm={() => ending && end.mutate(ending)}
      >
        <FormAlert error={isApiError(end.error, ErrorCode.SESSION_NOT_FOUND) ? null : end.error} />
      </ConfirmDialog>

      <ConfirmDialog
        open={endingAll}
        onOpenChange={(open) => {
          setEndingAll(open)
          if (!open) endAll.reset()
        }}
        title="Log out everywhere?"
        description="Every device will have to log in again, this one included."
        confirmLabel="Log out everywhere"
        destructive
        pending={endAll.isPending}
        onConfirm={() => endAll.mutate()}
      >
        <FormAlert error={endAll.error} />
      </ConfirmDialog>
    </>
  )
}

function SessionRow({ session, onEnd }: { session: Session; onEnd: () => void }) {
  const device = describeDevice(session.device)
  const Icon = ICONS[device.kind]
  return (
    <li className="flex items-center gap-4 py-4 first:pt-0 last:pb-0">
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="flex flex-wrap items-center gap-2 font-medium">
          <span className="truncate" title={session.device ?? undefined}>
            {device.label}
          </span>
          {session.current && <Badge>This device</Badge>}
        </p>
        <p className="text-sm text-muted-foreground">
          <span className="tabular-nums">{session.ip}</span> · Last active{' '}
          <time dateTime={session.lastUsedAt} title={formatDateTime(session.lastUsedAt)}>
            {formatRelative(session.lastUsedAt)}
          </time>
        </p>
        <p className="text-xs text-muted-foreground">
          Logged in <time dateTime={session.createdAt}>{formatDateTime(session.createdAt)}</time>
        </p>
      </div>
      <Button variant="ghost" size="sm" onClick={onEnd} aria-label={`Log out ${device.label}`}>
        Log out
      </Button>
    </li>
  )
}

function SessionSkeletons() {
  return (
    <ul className="divide-y" aria-label="Loading sessions">
      {[0, 1, 2].map((i) => (
        <li key={i} className="flex items-center gap-4 py-4 first:pt-0 last:pb-0">
          <Skeleton className="size-10 rounded-lg" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3 w-56" />
          </div>
        </li>
      ))}
    </ul>
  )
}
