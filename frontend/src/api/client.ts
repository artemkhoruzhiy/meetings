/** Thin fetch wrapper. All backend calls go through here so auth headers can be added in one place later. */
export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
  if (!res.ok) {
    // Backend returns RFC 9457 problem details: { status, detail, ... }
    const problem = await res.json().catch(() => null)
    throw new ApiError(res.status, problem?.detail ?? res.statusText)
  }
  return res.status === 204 ? (undefined as T) : res.json()
}
