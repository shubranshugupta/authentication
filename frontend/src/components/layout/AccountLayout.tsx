import { Outlet } from 'react-router'
import { SideNav } from './SideNav'

/** The account pages: the side navigation next to the page. */
export function AccountLayout() {
  return (
    <div className="flex flex-col gap-6 md:flex-row md:gap-10">
      <aside className="md:w-52 md:shrink-0">
        <SideNav />
      </aside>
      <div className="min-w-0 flex-1">
        <Outlet />
      </div>
    </div>
  )
}
