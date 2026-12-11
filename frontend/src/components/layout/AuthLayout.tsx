import { Outlet } from 'react-router'
import { Logo } from './Logo'
import { ThemeToggle } from './ThemeToggle'

/** Login, register, reset and the other pages for people who aren't logged in: one centred card. */
export function AuthLayout() {
  return (
    <div className="relative isolate flex min-h-svh flex-col">
      {/* A faint grid under a soft radial glow of the accent colour. */}
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-[linear-gradient(to_right,var(--border)_1px,transparent_1px),linear-gradient(to_bottom,var(--border)_1px,transparent_1px)] bg-size-[2.5rem_2.5rem] mask-[radial-gradient(ellipse_at_top,black,transparent_70%)] opacity-60"
      />
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 -z-10 h-96 bg-[radial-gradient(ellipse_at_top,color-mix(in_oklch,var(--primary)_18%,transparent),transparent_70%)]"
      />

      <header className="flex justify-end p-4">
        <ThemeToggle />
      </header>

      <main className="flex flex-1 flex-col items-center px-4 pt-4 pb-16 sm:pt-12">
        <Logo className="mb-8 text-lg" />
        <div className="w-full max-w-sm">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
