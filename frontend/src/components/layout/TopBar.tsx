import { NavLink } from 'react-router'
import { useAuth } from '@/lib/auth/context'
import { cn } from '@/lib/utils'
import { Logo } from './Logo'
import { ThemeToggle } from './ThemeToggle'
import { UserMenu } from './UserMenu'

export function TopBar() {
  const { user } = useAuth()
  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur supports-backdrop-filter:bg-background/60">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-4">
        <div className="flex min-w-0 items-center gap-3 sm:gap-6">
          <Logo />
          {/* Only admins have two areas to move between. */}
          {user?.role === 'ADMIN' && (
            <nav aria-label="Main">
              <ul className="flex gap-1">
                <TopLink to="/account">Account</TopLink>
                <TopLink to="/admin">Admin</TopLink>
              </ul>
            </nav>
          )}
        </div>
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <UserMenu />
        </div>
      </div>
    </header>
  )
}

function TopLink({ to, children }: { to: string; children: string }) {
  return (
    <li>
      <NavLink
        to={to}
        className={({ isActive }) =>
          cn(
            'flex h-9 items-center rounded-md px-2 text-sm font-medium text-muted-foreground transition-colors duration-150 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 sm:px-3',
            isActive && 'bg-muted text-foreground',
          )
        }
      >
        {children}
      </NavLink>
    </li>
  )
}
