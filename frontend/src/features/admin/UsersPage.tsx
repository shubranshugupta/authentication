import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { FormAlert } from '@/components/form/FormAlert'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { adminUsersPageKey, listUsers } from '@/lib/api/admin'
import { formatDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { fullName } from './full-name'
import { RoleBadge, StatusBadges } from './UserBadges'

const PAGE_SIZE = 20

/** Where the user page's "All users" link goes back to: this page of the list. */
export type UserPageLocationState = { listSearch?: string } | null

/** Every account, oldest first, a page at a time. ?page= is 1-based; the API's is 0-based. */
export function UsersPage() {
  const [params, setParams] = useSearchParams()
  const { search } = useLocation()
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1)
  const users = useQuery({
    queryKey: adminUsersPageKey(page - 1, PAGE_SIZE),
    queryFn: () => listUsers(page - 1, PAGE_SIZE),
    // The last page stays on screen while the next one loads: no flash of skeletons.
    placeholderData: keepPreviousData,
  })
  const goTo = (n: number) => setParams(n === 1 ? {} : { page: String(n) })

  const data = users.data
  const totalPages = data?.totalPages ?? 0
  return (
    <>
      <PageHeader
        title="Users"
        description={
          data ? `${data.totalElements} ${data.totalElements === 1 ? 'account' : 'accounts'}, oldest first.` : undefined
        }
      />
      {users.isError && !data ? (
        <div className="space-y-3">
          <FormAlert error={users.error} />
          <Button variant="outline" onClick={() => void users.refetch()}>
            Try again
          </Button>
        </div>
      ) : (
        <Card className="gap-0 py-0 shadow-sm dark:shadow-none">
          <Table
            aria-label="Users"
            aria-busy={users.isFetching}
            className={cn(users.isPlaceholderData && 'opacity-60')}
          >
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">User</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden pr-4 md:table-cell">Joined</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!data
                ? Array.from({ length: 5 }, (_, i) => (
                    <TableRow key={i}>
                      <TableCell className="pl-4" colSpan={3}>
                        <Skeleton className="h-9 w-full" />
                      </TableCell>
                    </TableRow>
                  ))
                : data.users.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell className="max-w-64 pl-4">
                        <Link
                          to={`/admin/users/${user.id}`}
                          state={{ listSearch: search } satisfies UserPageLocationState}
                          className="block truncate font-medium hover:underline focus-visible:underline focus-visible:outline-none"
                        >
                          {fullName(user)}
                        </Link>
                        <span className="block truncate text-muted-foreground">{user.email}</span>
                      </TableCell>
                      <TableCell>
                        {/* One column, wrapping: it fits a phone without scrolling sideways. */}
                        <span className="flex flex-wrap gap-1">
                          <RoleBadge role={user.role} />
                          <StatusBadges user={user} />
                        </span>
                      </TableCell>
                      <TableCell className="hidden pr-4 text-muted-foreground md:table-cell">
                        {formatDateTime(user.createdAt)}
                      </TableCell>
                    </TableRow>
                  ))}
            </TableBody>
          </Table>
          {data && data.users.length === 0 && (
            <div className="space-y-3 p-6 text-center text-sm text-muted-foreground">
              <p>{page > 1 ? 'There’s no one on this page.' : 'No accounts yet.'}</p>
              {page > 1 && (
                <Button variant="outline" size="sm" onClick={() => goTo(1)}>
                  Go to the first page
                </Button>
              )}
            </div>
          )}
          {totalPages > 1 && (
            <nav aria-label="Pages" className="flex items-center justify-between gap-2 border-t px-4 py-3 text-sm">
              <span className="text-muted-foreground">
                Page {Math.min(page, totalPages)} of {totalPages}
              </span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => goTo(page - 1)}>
                  <ChevronLeftIcon aria-hidden /> Previous
                </Button>
                <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => goTo(page + 1)}>
                  Next <ChevronRightIcon aria-hidden />
                </Button>
              </div>
            </nav>
          )}
        </Card>
      )}
    </>
  )
}
