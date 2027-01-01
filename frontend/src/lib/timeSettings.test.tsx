import type { ReactNode } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { getLocalTimeZone, resetLocalTimeZone, setLocalTimeZone } from '@internationalized/date'
import { authKeys, type User } from '@/api/auth'
import { setToken } from '@/api/token'
import { inAnHour } from '@/test/token'
import { testUser } from '@/test/user'
import { defaultTimeSettings, formatDate, formatTime, useTimeSettings } from './timeSettings'

const DEFAULTS = { timeZone: getLocalTimeZone(), timeFormat: 'TWENTY_FOUR_HOUR' }

beforeEach(() => {
  localStorage.clear()
  setToken('a.b.c', inAnHour())
})

function renderSettings(fetchMock: () => Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn(fetchMock))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return { client, ...renderHook(() => useTimeSettings(), { wrapper }) }
}

const respondWith = (user: User) => async () => Response.json(user)
const failing = async () => Response.json({ detail: 'Database is down' }, { status: 500 })

test('are unknown until the user has loaded, then the chosen ones', async () => {
  let respond!: (response: Response) => void
  const { result } = renderSettings(() => new Promise((resolve) => (respond = resolve)))
  expect(result.current).toEqual({ settings: undefined, error: null })

  await act(async () => respond(Response.json(testUser({ timeZone: 'Asia/Tokyo', timeFormat: 'TWELVE_HOUR' }))))

  await waitFor(() => expect(result.current.settings).toEqual({ timeZone: 'Asia/Tokyo', timeFormat: 'TWELVE_HOUR' }))
})

test('use the zone of the device for an account on "Automatic"', async () => {
  const { result } = renderSettings(respondWith(testUser()))

  await waitFor(() => expect(result.current.settings).toEqual(DEFAULTS))
})

test('fall back to the zone of the device when the browser does not know the chosen one', async () => {
  const { result } = renderSettings(respondWith(testUser({ timeZone: 'Mars/Olympus', timeFormat: 'TWELVE_HOUR' })))

  await waitFor(() => expect(result.current.settings).toEqual({ ...DEFAULTS, timeFormat: 'TWELVE_HOUR' }))
})

test('are the defaults at once without a signed-in user', () => {
  localStorage.clear()
  const { result } = renderSettings(failing)

  expect(result.current).toEqual({ settings: DEFAULTS, error: null })
  expect(fetch).not.toHaveBeenCalled()
})

test('report why they could not be loaded, instead of guessing', async () => {
  const { result } = renderSettings(failing)

  await waitFor(() => expect(result.current.error?.message).toBe('Database is down'))
  expect(result.current.settings).toBeUndefined()
})

test('stay as they were when loading them again fails', async () => {
  const { client, result } = renderSettings(respondWith(testUser({ timeZone: 'Asia/Tokyo' })))
  await waitFor(() => expect(result.current.settings).toBeDefined())

  vi.stubGlobal('fetch', vi.fn(failing))
  await act(() => client.invalidateQueries({ queryKey: authKeys.me }))

  expect(client.getQueryState(authKeys.me)?.error?.message).toBe('Database is down')
  expect(result.current).toEqual({
    settings: { timeZone: 'Asia/Tokyo', timeFormat: 'TWENTY_FOUR_HOUR' },
    error: null,
  })
})

test('the default zone is UTC when the device does not know its own', () => {
  setLocalTimeZone('Etc/Unknown')
  try {
    expect(defaultTimeSettings().timeZone).toBe('UTC')
  } finally {
    resetLocalTimeZone()
  }
})

test('formats an instant in the chosen zone and format', () => {
  const instant = new Date('2030-01-15T15:05:00Z')
  const tokyo = { timeZone: 'Asia/Tokyo', timeFormat: 'TWENTY_FOUR_HOUR' } as const
  expect(formatTime(instant, tokyo)).toBe('00:05')
  expect(formatTime(instant, { ...tokyo, timeFormat: 'TWELVE_HOUR' })).toBe('12:05 am')
  expect(formatDate(instant, { day: 'numeric', month: 'short' }, tokyo)).toBe('16 Jan')
})
