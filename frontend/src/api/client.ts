import { clearToken, getToken } from './token'

/** Thin fetch wrapper. All backend calls go through here, so the auth header is added in one place. */
export class ApiError extends Error {
  readonly status: number
  /** Per-field messages from a 400 validation failure (the problem's `errors` map), keyed by request field name. */
  readonly fieldErrors: Record<string, string>

  constructor(status: number, message: string, fieldErrors: Record<string, string> = {}) {
    super(message)
    this.status = status
    this.fieldErrors = fieldErrors
  }
}

/** The `Authorization` header for a token, or no header without one. */
export function authHeaders(token: string | null): Record<string, string> {
  return token ? { Authorization: `Bearer ${token}` } : {}
}

/**
 * Builds the `ApiError` for a failed response, and drops the token if the backend rejected it. Shared by `api()`,
 * uploads (XMLHttpRequest) and downloads.
 *
 * @param problem the parsed response body, or null if it wasn't JSON
 * @param sentToken the token the request carried, or null without one
 */
export function toApiError(status: number, statusText: string, problem: unknown, sentToken: string | null): ApiError {
  // A 401 on an authenticated call means the token was rejected; dropping it sends the user back to login. Unless a
  // password change has replaced it since the request was sent: the new token is still good.
  if (status === 401 && sentToken !== null && sentToken === getToken()) clearToken()
  // Backend returns RFC 9457 problem details: { status, detail, errors?, ... }
  const body = (problem ?? {}) as { detail?: string; errors?: Record<string, string> }
  return new ApiError(status, body.detail ?? (statusText || `Request failed (${status})`), body.errors ?? {})
}

/** `fetch` against `/api` with the bearer token. Throws `ApiError` on a non-2xx response. */
export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  const token = getToken()
  const res = await fetch(`/api${path}`, { ...init, headers: { ...authHeaders(token), ...init?.headers } })
  if (!res.ok) {
    const problem = await res.json().catch(() => null)
    throw toApiError(res.status, res.statusText, problem, token)
  }
  return res
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(path, { ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } })
  return res.status === 204 ? (undefined as T) : res.json()
}
