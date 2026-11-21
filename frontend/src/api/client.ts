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

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getToken()
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  })
  if (!res.ok) {
    // A 401 on an authenticated call means the token was rejected; dropping it sends the user back to login.
    if (res.status === 401 && token) clearToken()
    // Backend returns RFC 9457 problem details: { status, detail, errors?, ... }
    const problem = await res.json().catch(() => null)
    throw new ApiError(res.status, problem?.detail ?? res.statusText, problem?.errors ?? {})
  }
  return res.status === 204 ? (undefined as T) : res.json()
}
