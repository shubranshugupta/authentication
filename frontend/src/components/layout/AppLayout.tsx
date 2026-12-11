import { Outlet } from 'react-router'
import { TopBar } from './TopBar'

/** The logged-in area: a top bar over the page. */
export function AppLayout() {
  return (
    <div className="flex min-h-svh flex-col">
      <TopBar />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:py-10">
        <Outlet />
      </main>
    </div>
  )
}
