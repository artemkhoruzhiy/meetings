import { useSyncExternalStore } from 'react'

/**
 * The JWT from login, kept in localStorage so it survives reloads. Anything that changes it notifies subscribers,
 * so `useIsAuthenticated` re-renders and route guards react to login, logout and expired sessions.
 */
const STORAGE_KEY = 'meetings.auth'

interface StoredToken {
  token: string
  expiresAt: string
}

const listeners = new Set<() => void>()

function read(): StoredToken | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as StoredToken) : null
  } catch {
    return null
  }
}

function notify() {
  listeners.forEach((listener) => listener())
}

/** The current token, or null if there is none or it has expired. */
export function getToken(): string | null {
  const stored = read()
  if (!stored) return null
  if (new Date(stored.expiresAt).getTime() <= Date.now()) {
    clearToken()
    return null
  }
  return stored.token
}

export function setToken(token: string, expiresAt: string) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ token, expiresAt } satisfies StoredToken))
  notify()
}

export function clearToken() {
  if (localStorage.getItem(STORAGE_KEY) === null) return
  localStorage.removeItem(STORAGE_KEY)
  notify()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useIsAuthenticated(): boolean {
  return useSyncExternalStore(subscribe, () => getToken() !== null)
}
