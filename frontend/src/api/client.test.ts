import { api, ApiError } from './client'
import { getToken, setToken } from './token'
import { inAnHour } from '@/test/token'

function lastRequestHeaders(fetchMock: ReturnType<typeof vi.fn>): Record<string, string> {
  return fetchMock.mock.calls.at(-1)![1].headers
}

beforeEach(() => localStorage.clear())

test('sends the stored token as a bearer header', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response('[]', { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
  setToken('abc.def.ghi', inAnHour())

  await api('/meetings')

  expect(lastRequestHeaders(fetchMock).Authorization).toBe('Bearer abc.def.ghi')
})

test('sends no auth header without a token', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response('[]', { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)

  await api('/meetings')

  expect(lastRequestHeaders(fetchMock)).not.toHaveProperty('Authorization')
})

test('ignores and drops an expired token', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response('[]', { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
  setToken('old.token.value', new Date(Date.now() - 1000).toISOString())

  await api('/meetings')

  expect(lastRequestHeaders(fetchMock)).not.toHaveProperty('Authorization')
  expect(localStorage.length).toBe(0)
})

test('exposes per-field validation errors', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ status: 400, detail: 'Some fields are invalid', errors: { login: 'Enter a login' } }),
          { status: 400 },
        ),
      ),
  )

  const error = await api('/auth/register').catch((e: unknown) => e)

  expect(error).toBeInstanceOf(ApiError)
  expect((error as ApiError).fieldErrors).toEqual({ login: 'Enter a login' })
})

test('drops the token when the backend rejects it', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ status: 401, detail: 'Invalid or expired bearer token' }), { status: 401 }),
      ),
  )
  setToken('revoked.token.value', inAnHour())

  await expect(api('/meetings')).rejects.toEqual(new ApiError(401, 'Invalid or expired bearer token'))
  expect(getToken()).toBeNull()
})

test('keeps a token that replaced the rejected one while the request was running', async () => {
  let respond!: (response: Response) => void
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise<Response>((resolve) => (respond = resolve))),
  )
  setToken('old.token.value', inAnHour())

  const request = api('/meetings')
  // A password change revokes the old token and brings a new one.
  setToken('new.token.value', inAnHour())
  respond(new Response(JSON.stringify({ status: 401, detail: 'Invalid or expired bearer token' }), { status: 401 }))

  await expect(request).rejects.toBeInstanceOf(ApiError)
  expect(getToken()).toBe('new.token.value')
})
