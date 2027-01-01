import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './client'
import { clearToken, setToken, useIsAuthenticated } from './token'

// Mirrors AuthDtos on the backend. Replace with generated types once OpenAPI codegen is set up.
export interface Credentials {
  login: string
  password: string
}

export type TimeFormat = 'TWENTY_FOUR_HOUR' | 'TWELVE_HOUR'

export interface User {
  id: string
  login: string
  displayName: string | null
  /** Changes whenever the avatar changes; null without one. */
  avatarId: string | null
  /** IANA zone to show times in; null means "Automatic", the zone of the device. */
  timeZone: string | null
  timeFormat: TimeFormat
  createdAt: string
}

export interface TokenResponse {
  token: string
  tokenType: 'Bearer'
  expiresAt: string
}

/** What to call the user in the UI: the display name, or the login without one. */
export const userName = (user: User) => user.displayName ?? user.login

export const authKeys = {
  me: ['auth', 'me'] as const,
}

export function useLogin() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: Credentials) =>
      api<TokenResponse>('/auth/login', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: ({ token, expiresAt }) => {
      // A session that ended without logging out, such as an expired one, leaves its user's data in the cache.
      queryClient.removeQueries()
      setToken(token, expiresAt)
    },
  })
}

/** Creates the account only. The caller logs in afterwards, so a failed login can't hide a successful registration. */
export function useRegister() {
  return useMutation({
    mutationFn: (body: Credentials) => api<User>('/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  })
}

export function useCurrentUser() {
  return useQuery({
    queryKey: authKeys.me,
    queryFn: () => api<User>('/auth/me'),
    enabled: useIsAuthenticated(),
  })
}

/** Drops the token and every cached response, so the next user never sees the previous one's data. */
export function useLogout() {
  const queryClient = useQueryClient()
  return () => {
    clearToken()
    queryClient.clear()
  }
}
