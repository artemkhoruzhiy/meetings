import { NavLink, Outlet } from 'react-router'
import { useCurrentUser, useLogout } from '@/api/auth'

export function Layout() {
  const { data: user } = useCurrentUser()
  const logout = useLogout()

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b bg-white">
        <nav className="mx-auto flex max-w-5xl items-center gap-6 px-4 py-3">
          <span className="font-semibold">Meetings</span>
          <NavLink to="/meetings" className={({ isActive }) => (isActive ? 'font-medium' : 'text-slate-500')}>
            Schedule
          </NavLink>
          <span className="ml-auto text-sm text-slate-500">{user?.login}</span>
          <button type="button" onClick={logout} className="text-sm text-slate-500 underline">
            Log out
          </button>
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  )
}
