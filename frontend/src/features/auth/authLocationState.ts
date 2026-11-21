import { useLocation } from 'react-router'

/** Router state passed between /login and /register (and from the auth guard). */
export interface AuthLocationState {
  /** Where to go after logging in. */
  from?: string
  /** A message to show above the form, e.g. after registering. */
  notice?: string
  /** Prefills the login field. */
  login?: string
}

export function useAuthLocationState(): AuthLocationState {
  return (useLocation().state as AuthLocationState | null) ?? {}
}
