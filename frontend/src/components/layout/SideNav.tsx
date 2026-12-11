import {
  KeyRoundIcon,
  MailIcon,
  MonitorSmartphoneIcon,
  TriangleAlertIcon,
  UserIcon,
  type LucideIcon,
} from 'lucide-react'
import { NavLink } from 'react-router'
import { cn } from '@/lib/utils'

type NavItem = { to: string; label: string; icon: LucideIcon; end?: boolean; danger?: boolean }

const ACCOUNT_NAV: NavItem[] = [
  { to: '/account', label: 'Profile', icon: UserIcon, end: true },
  { to: '/account/security', label: 'Security', icon: KeyRoundIcon },
  { to: '/account/sessions', label: 'Sessions', icon: MonitorSmartphoneIcon },
  { to: '/account/email', label: 'Email', icon: MailIcon },
  { to: '/account/delete', label: 'Danger zone', icon: TriangleAlertIcon, danger: true },
]

/** A column on wide screens; a row of tabs that scrolls sideways on phones. */
export function SideNav() {
  return (
    <nav aria-label="Account" className="-mx-4 overflow-x-auto px-4 md:mx-0 md:overflow-visible md:px-0">
      <ul className="flex gap-1 md:flex-col">
        {ACCOUNT_NAV.map(({ to, label, icon: Icon, end, danger }) => (
          <li key={to} className="shrink-0">
            <NavLink
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  'flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors duration-150 outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50',
                  isActive && 'bg-muted text-foreground',
                  danger && 'hover:text-destructive',
                  danger && isActive && 'text-destructive',
                )
              }
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
