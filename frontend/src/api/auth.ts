import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './client'
import { clearToken, setToken, useIsAuthenticated } from './token'

// Mirrors AuthDtos on the backend. Replace with generated types once OpenAPI codegen is set up.
export interface Credentials {
  login: string
  password: string
}

export interface User {
  id: string
  login: string
  displayName: string | null
  createdAt: string
}

export interface TokenResponse {
  token: string
  tokenType: 'Bearer'
  expiresAt: string
}

export const authKeys = {
  me: ['auth', 'me'] as const,
}

export function useLogin() {
  return useMutation({
    mutationFn: (body: Credentials) =>
      api<TokenResponse>('/auth/login', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: ({ token, expiresAt }) => setToken(token, expiresAt),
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
