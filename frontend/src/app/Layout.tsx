import { NavLink, Outlet } from 'react-router'
import { Avatar, Button } from '@heroui/react'
import { useCurrentUser, useLogout } from '@/api/auth'

const navLink = ({ isActive }: { isActive: boolean }) =>
  `inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
    isActive ? 'bg-default text-foreground' : 'text-muted hover:text-foreground'
  }`

/** The first letters of the first two words, e.g. "AL" for "Ada Lovelace". */
function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join('')
    .toUpperCase()
}

/** Initials and name, linking to the profile. Narrow screens show the initials only; the name stays readable to AT. */
function ProfileLink({ name }: { name: string }) {
  return (
    <NavLink to="/profile" className={(state) => `${navLink(state)} min-w-11 justify-center gap-2`}>
      <Avatar aria-hidden="true" size="sm" color="accent" variant="soft" className="shrink-0">
        <Avatar.Fallback>{initials(name)}</Avatar.Fallback>
      </Avatar>
      <span className="max-w-48 truncate max-sm:sr-only">{name}</span>
    </NavLink>
  )
}

export function Layout() {
  const { data: user } = useCurrentUser()
  const logout = useLogout()

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="border-b border-separator bg-surface">
        <nav aria-label="Main" className="mx-auto flex max-w-5xl items-center gap-1 px-4 py-2">
          {/* Hidden on narrow screens to make room for the profile link. */}
          <span className="mr-3 hidden font-semibold sm:inline">Meetings</span>
          <NavLink to="/" end className={navLink}>
            Home
          </NavLink>
          <NavLink to="/meetings" className={navLink}>
            Schedule
          </NavLink>
          <div className="ml-auto flex min-w-0 items-center gap-1">
            {user && <ProfileLink name={user.displayName ?? user.login} />}
            <Button variant="tertiary" onPress={logout} className="min-h-11 shrink-0">
              Log out
            </Button>
          </div>
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6 sm:py-10">
        <Outlet />
      </main>
    </div>
  )
}
