import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { resetLocalTimeZone, setLocalTimeZone } from '@internationalized/date'
import { authKeys, useCurrentUser, type User } from '@/api/auth'
import { clearToken, setToken } from '@/api/token'
import { inAnHour } from '@/test/token'
import { testUser } from '@/test/user'
import { TimeSettingsForm } from './TimeSettingsForm'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

/** Answers a save with `respond`, and `/auth/me` with `me`, or a failure without it. */
function stubSave(respond: () => Response | Promise<Response>, me?: User) {
  const save = vi.fn(async (_init?: RequestInit) => respond())
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/profile/preferences')) return save(init)
    return me ? json(me) : json({ detail: 'Database is down' }, 503)
  })
  vi.stubGlobal('fetch', fetch)
  return save
}

/** The form for the cached user, as on the profile page. */
function CurrentUserForm() {
  const { data: user } = useCurrentUser()
  return user && <TimeSettingsForm user={user} />
}

function renderForm(user: User) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(authKeys.me, user)
  render(
    <QueryClientProvider client={client}>
      <CurrentUserForm />
    </QueryClientProvider>,
  )
  return client
}

const zoneButton = () => screen.getByRole('button', { name: /Time zone/ })
const radio = (name: RegExp) => screen.getByRole('radio', { name })
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Save time settings' }))
const optionNames = () => screen.getAllByRole('option').map((option) => option.textContent)

function searchZones(text: string) {
  fireEvent.click(zoneButton())
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search time zones' }), { target: { value: text } })
}

function pickZone(name: string) {
  searchZones(name)
  fireEvent.click(screen.getByRole('option', { name }))
}

const sentBody = (save: ReturnType<typeof stubSave>) => JSON.parse(String(save.mock.calls[0][0]?.body))

beforeEach(() => {
  localStorage.clear()
  setToken('a.b.c', inAnHour())
  setLocalTimeZone('America/New_York')
  // Finding an option among all 420 takes seconds in jsdom. timeZones.test.ts covers the whole list.
  vi.spyOn(Intl, 'supportedValuesOf').mockReturnValue(['America/New_York', 'America/Sao_Paulo', 'Asia/Tokyo'])
})
afterEach(() => {
  resetLocalTimeZone()
  vi.restoreAllMocks()
})

test('shows the defaults of a new account, with the zone of the device', () => {
  renderForm(testUser())

  expect(zoneButton()).toHaveTextContent('Automatic (America/New York)')
  expect(radio(/^24-hour/)).toBeChecked()
})

test.each([
  ['loading the user again succeeds', true],
  ['loading the user again fails', false],
])('finds a zone by part of its name and applies it to the app at once, when %s', async (_, loads) => {
  const saved = testUser({ timeZone: 'America/Sao_Paulo', timeFormat: 'TWELVE_HOUR' })
  const save = stubSave(() => json(saved), loads ? saved : undefined)
  const client = renderForm(testUser())

  searchZones('sao p')
  expect(optionNames()).toEqual(['America/Sao Paulo'])
  fireEvent.click(screen.getByRole('option'))
  fireEvent.click(radio(/^12-hour/))
  submit()

  expect(await screen.findByText('Time settings saved.')).toBeInTheDocument()
  expect(save).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ method: 'PUT' }))
  expect(sentBody(save)).toEqual({ timeZone: 'America/Sao_Paulo', timeFormat: 'TWELVE_HOUR' })
  // Every page takes the settings from the cached user.
  expect(client.getQueryData(authKeys.me)).toEqual(saved)
  await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/auth/me', expect.anything()))
  expect(zoneButton()).toHaveTextContent('America/Sao Paulo')
})

test.each([
  ['nobody else has logged in', undefined],
  ['another user has logged in', testUser({ id: 'u2', login: 'bob' })],
])('does not cache the user after they have logged out during the save, when %s', async (_, next) => {
  let respond!: (response: Response) => void
  stubSave(() => new Promise((resolve) => (respond = resolve)))
  const client = renderForm(testUser())
  submit()
  expect(await screen.findByText('Saving…')).toBeInTheDocument()

  act(() => clearToken())
  client.removeQueries()
  if (next) client.setQueryData(authKeys.me, next)
  await act(async () => respond(json(testUser({ timeZone: 'Asia/Tokyo' }))))

  await waitFor(() => expect(client.isMutating()).toBe(0))
  expect(client.getQueryData(authKeys.me)).toEqual(next)
})

test('applies the settings even if a password change replaces the token during the save', async () => {
  const saved = testUser({ timeZone: 'Asia/Tokyo' })
  let respond!: (response: Response) => void
  // Loading the user again fails, so the app has only what the save returns.
  stubSave(() => new Promise((resolve) => (respond = resolve)))
  const client = renderForm(testUser())
  pickZone('Asia/Tokyo')
  submit()
  expect(await screen.findByText('Saving…')).toBeInTheDocument()

  act(() => setToken('d.e.f', inAnHour()))
  await act(async () => respond(json(saved)))

  expect(await screen.findByText('Time settings saved.')).toBeInTheDocument()
  expect(client.getQueryData(authKeys.me)).toEqual(saved)
  expect(zoneButton()).toHaveTextContent('Asia/Tokyo')
})

test('"Automatic" comes first and is saved as no zone', async () => {
  const user = testUser({ timeZone: 'Asia/Tokyo', timeFormat: 'TWELVE_HOUR' })
  const save = stubSave(() => json({ ...user, timeZone: null }))
  renderForm(user)
  expect(zoneButton()).toHaveTextContent('Asia/Tokyo')
  expect(radio(/^12-hour/)).toBeChecked()

  fireEvent.click(zoneButton())
  expect(optionNames()[0]).toBe('Automatic (America/New York)')
  fireEvent.click(screen.getAllByRole('option')[0])
  submit()

  expect(await screen.findByText('Time settings saved.')).toBeInTheDocument()
  expect(sentBody(save)).toEqual({ timeZone: null, timeFormat: 'TWELVE_HOUR' })
})

test.each(['America/Sao_Paulo', 'sao paulo '])('finds a zone when "%s" is typed', (text) => {
  renderForm(testUser())

  searchZones(text)

  expect(optionNames()).toEqual(['America/Sao Paulo'])
})

test('says so when no zone matches the search', () => {
  renderForm(testUser())

  searchZones('Atlantis')

  expect(screen.getByText('No time zones found')).toBeInTheDocument()
})

test("shows the backend's messages under their fields", async () => {
  const errors = { timeZone: 'Choose a time zone from the list', timeFormat: 'Choose a 24-hour or 12-hour clock' }
  stubSave(() => json({ detail: 'Some fields are invalid', errors }, 400))
  renderForm(testUser())

  submit()

  await waitFor(() => expect(zoneButton()).toHaveAccessibleDescription(expect.stringContaining(errors.timeZone)))
  expect(screen.getByRole('radiogroup')).toHaveAccessibleDescription(expect.stringContaining(errors.timeFormat))
  expect(screen.queryByText('Time settings saved.')).not.toBeInTheDocument()

  // Another choice takes both messages away, so the form can be sent again.
  stubSave(() => json(testUser({ timeZone: 'Asia/Tokyo' })))
  pickZone('Asia/Tokyo')
  submit()
  expect(await screen.findByText('Time settings saved.')).toBeInTheDocument()
  expect(screen.queryByText(errors.timeZone)).not.toBeInTheDocument()
  expect(screen.queryByText(errors.timeFormat)).not.toBeInTheDocument()
})

test('shows other failures for the whole form and keeps the choice', async () => {
  stubSave(() => json({ detail: 'Database is down' }, 500))
  renderForm(testUser())

  pickZone('Asia/Tokyo')
  submit()

  expect(await screen.findByRole('alert')).toHaveTextContent('Database is down')
  expect(zoneButton()).toHaveTextContent('Asia/Tokyo')
})

test('is locked during a save, and takes the success message away at the next change', async () => {
  let respond!: (response: Response) => void
  stubSave(() => new Promise((resolve) => (respond = resolve)))
  renderForm(testUser())

  submit()
  expect(await screen.findByText('Saving…')).toBeInTheDocument()
  expect(zoneButton()).toBeDisabled()
  fireEvent.click(radio(/^12-hour/))
  expect(radio(/^24-hour/)).toBeChecked()

  respond(json(testUser()))
  expect(await screen.findByText('Time settings saved.')).toBeInTheDocument()
  fireEvent.click(radio(/^12-hour/))
  expect(radio(/^12-hour/)).toBeChecked()
  expect(screen.queryByText('Time settings saved.')).not.toBeInTheDocument()
})

test('a setting changed elsewhere shows up here, unless it is being changed here too', async () => {
  const client = renderForm(testUser())
  fireEvent.click(radio(/^12-hour/))

  client.setQueryData(authKeys.me, testUser({ timeZone: 'Asia/Tokyo' }))

  await waitFor(() => expect(zoneButton()).toHaveTextContent('Asia/Tokyo'))
  expect(radio(/^12-hour/)).toBeChecked()
})

test('a setting changed elsewhere after a save here is not overwritten by the next one', async () => {
  const saved = testUser({ timeZone: 'Asia/Tokyo' })
  stubSave(() => json(saved), saved)
  const client = renderForm(testUser())
  pickZone('Asia/Tokyo')
  submit()
  expect(await screen.findByText('Time settings saved.')).toBeInTheDocument()

  const save = stubSave(() => json(testUser()))
  client.setQueryData(authKeys.me, testUser({ timeZone: 'America/Sao_Paulo' }))
  await waitFor(() => expect(zoneButton()).toHaveTextContent('America/Sao Paulo'))
  fireEvent.click(radio(/^12-hour/))
  submit()

  await waitFor(() => expect(save).toHaveBeenCalled())
  expect(sentBody(save)).toEqual({ timeZone: 'America/Sao_Paulo', timeFormat: 'TWELVE_HOUR' })
})

test('"Automatic" shows the current name of a renamed city', () => {
  setLocalTimeZone('Asia/Calcutta')
  renderForm(testUser())

  expect(zoneButton()).toHaveTextContent('Automatic (Asia/Kolkata)')
})

test('fails at once without a connection, instead of staying locked', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
  onlineManager.setOnline(false)
  try {
    renderForm(testUser())
    submit()

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server')
  } finally {
    onlineManager.setOnline(true)
  }
})
