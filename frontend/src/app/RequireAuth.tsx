import { Navigate, Outlet, useLocation } from 'react-router'
import { useIsAuthenticated } from '@/api/token'

/** Route guard: sends visitors without a valid token to /login, remembering where they were going. */
export function RequireAuth() {
  const isAuthenticated = useIsAuthenticated()
  const location = useLocation()
  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  }
  return <Outlet />
}
