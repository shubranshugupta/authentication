import { Outlet } from 'react-router'
import { NavigationProgress } from './NavigationProgress'
import { TopBar } from './TopBar'

/** The logged-in area: a top bar over the page. */
export function AppLayout() {
  return (
    <div className="flex min-h-svh flex-col">
      {/* The first Tab stop: past the top bar and the side nav, straight to the page. */}
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-background px-3 py-2 text-sm font-medium shadow-md ring-3 ring-ring/50 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <NavigationProgress />
      <TopBar />
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 outline-none md:py-10">
        <Outlet />
      </main>
    </div>
  )
}
