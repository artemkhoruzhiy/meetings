import type { User } from '@/api/auth'

/** A user as `/auth/me` returns them, with the settings every account starts with. */
export const testUser = (overrides: Partial<User> = {}): User => ({
  id: 'u1',
  login: 'alice',
  displayName: null,
  avatarId: null,
  timeZone: null,
  timeFormat: 'TWENTY_FOUR_HOUR',
  createdAt: '2026-01-01T00:00:00Z',
  ...overrides,
})
