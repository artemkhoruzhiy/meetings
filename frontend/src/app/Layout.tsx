import { NavLink, Outlet } from 'react-router'
import { Button } from '@heroui/react'
import { useCurrentUser, useLogout } from '@/api/auth'

const navLink = ({ isActive }: { isActive: boolean }) =>
  `inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
    isActive ? 'bg-default text-foreground' : 'text-muted hover:text-foreground'
  }`

export function Layout() {
  const { data: user } = useCurrentUser()
  const logout = useLogout()

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="border-b border-separator bg-surface">
        <nav aria-label="Main" className="mx-auto flex max-w-5xl items-center gap-1 px-4 py-2">
          <span className="mr-3 font-semibold">Meetings</span>
          <NavLink to="/" end className={navLink}>
            Home
          </NavLink>
          <NavLink to="/meetings" className={navLink}>
            Schedule
          </NavLink>
          <span className="ml-auto hidden max-w-60 truncate pr-2 text-sm text-muted sm:block">{user?.login}</span>
          <Button variant="tertiary" onPress={logout} className="ml-auto min-h-11 sm:ml-0">
            Log out
          </Button>
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6 sm:py-10">
        <Outlet />
      </main>
    </div>
  )
}
