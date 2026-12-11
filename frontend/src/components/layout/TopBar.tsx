import { Logo } from './Logo'
import { ThemeToggle } from './ThemeToggle'

export function TopBar() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur supports-backdrop-filter:bg-background/60">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4">
        <Logo />
        <div className="flex items-center gap-1">
          <ThemeToggle />
          {/* The user menu (initials, Log out) comes with the auth state, in step 2. */}
        </div>
      </div>
    </header>
  )
}
