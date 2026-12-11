import { Badge } from '@/components/ui/badge'
import type { AdminUser } from '@/lib/api/types'

export function RoleBadge({ role }: { role: AdminUser['role'] }) {
  return role === 'ADMIN' ? <Badge>Admin</Badge> : <Badge variant="secondary">User</Badge>
}

/** What's out of the ordinary about an account; nothing for a plain, active one. */
export function StatusBadges({ user }: { user: AdminUser }) {
  return (
    <span className="flex flex-wrap gap-1">
      {user.locked && <Badge variant="destructive">Locked</Badge>}
      {!user.emailVerified && <Badge variant="outline">Unverified</Badge>}
      {user.twoFactorEnabled && <Badge variant="secondary">2FA</Badge>}
    </span>
  )
}
