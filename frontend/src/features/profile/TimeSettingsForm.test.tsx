import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { resetLocalTimeZone, setLocalTimeZone } from '@internationalized/date'
import type { User } from '@/api/auth'
import { testUser } from '@/test/user'
import { TimeSettingsForm } from './TimeSettingsForm'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

function stubSave(respond: () => Response | Promise<Response>) {
  const fetch = vi.fn(async (_url: string, _init?: RequestInit) => respond())
  vi.stubGlobal('fetch', fetch)
  return fetch
}

function renderForm(user: User) {
  const client = new QueryClient()
  const form = (current: User) => (
    <QueryClientProvider client={client}>
      <TimeSettingsForm user={current} />
    </QueryClientProvider>
  )
  const { rerender } = render(form(user))
  return { client, showUser: (current: User) => rerender(form(current)) }
}

const zoneButton = () => screen.getByRole('button', { name: /Time zone/ })
const radio = (name: RegExp) => screen.getByRole('radio', { name })
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save time settings' }))
const optionNames = () => screen.getAllByRole('option').map((option) => option.textContent)

function searchZones(text: string) {
  fireEvent.click(zoneButton())
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search time zones' }), { target: { value: text } })
}

function pickZone(name: string) {
  searchZones(name)
  fireEvent.click(screen.getByRole('option', { name }))
}

const sentBody = (fetch: ReturnType<typeof stubSave>) => JSON.parse(String(fetch.mock.calls[0][1]?.body))

beforeEach(() => {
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

test('finds a zone by part of its name and saves it with the format', async () => {
  const user = testUser()
  const fetch = stubSave(() => json({ ...user, timeZone: 'America/Sao_Paulo', timeFormat: 'TWELVE_HOUR' }))
  const { client } = renderForm(user)
  const invalidate = vi.spyOn(client, 'invalidateQueries')

  searchZones('sao p')
  expect(optionNames()).toEqual(['America/Sao Paulo'])
  fireEvent.click(screen.getByRole('option'))
  fireEvent.click(radio(/^12-hour/))
  save()

  expect(await screen.findByText('Time settings saved.')).toBeInTheDocument()
  expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/profile/preferences', expect.objectContaining({ method: 'PUT' }))
  expect(sentBody(fetch)).toEqual({ timeZone: 'America/Sao_Paulo', timeFormat: 'TWELVE_HOUR' })
  // Every page takes the settings from the cached user.
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['auth', 'me'] })
  expect(zoneButton()).toHaveTextContent('America/Sao Paulo')
})

test('"Automatic" comes first and is saved as no zone', async () => {
  const user = testUser({ timeZone: 'Asia/Tokyo', timeFormat: 'TWELVE_HOUR' })
  const fetch = stubSave(() => json({ ...user, timeZone: null }))
  renderForm(user)
  expect(zoneButton()).toHaveTextContent('Asia/Tokyo')
  expect(radio(/^12-hour/)).toBeChecked()

  fireEvent.click(zoneButton())
  expect(optionNames()[0]).toBe('Automatic (America/New York)')
  fireEvent.click(screen.getAllByRole('option')[0])
  save()

  expect(await screen.findByText('Time settings saved.')).toBeInTheDocument()
  expect(sentBody(fetch)).toEqual({ timeZone: null, timeFormat: 'TWELVE_HOUR' })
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

  save()

  await waitFor(() => expect(zoneButton()).toHaveAccessibleDescription(expect.stringContaining(errors.timeZone)))
  expect(screen.getByRole('radiogroup')).toHaveAccessibleDescription(expect.stringContaining(errors.timeFormat))
  expect(screen.queryByText('Time settings saved.')).not.toBeInTheDocument()

  // Another choice takes both messages away, so the form can be sent again.
  stubSave(() => json(testUser({ timeZone: 'Asia/Tokyo' })))
  pickZone('Asia/Tokyo')
  save()
  expect(await screen.findByText('Time settings saved.')).toBeInTheDocument()
  expect(screen.queryByText(errors.timeZone)).not.toBeInTheDocument()
  expect(screen.queryByText(errors.timeFormat)).not.toBeInTheDocument()
})

test('shows other failures for the whole form and keeps the choice', async () => {
  stubSave(() => json({ detail: 'Database is down' }, 500))
  renderForm(testUser())

  pickZone('Asia/Tokyo')
  save()

  expect(await screen.findByRole('alert')).toHaveTextContent('Database is down')
  expect(zoneButton()).toHaveTextContent('Asia/Tokyo')
})

test('is locked during a save, and takes the success message away at the next change', async () => {
  let respond!: (response: Response) => void
  stubSave(() => new Promise((resolve) => (respond = resolve)))
  renderForm(testUser())

  save()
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

test('a setting changed elsewhere shows up here, unless it is being changed here too', () => {
  const { showUser } = renderForm(testUser())
  fireEvent.click(radio(/^12-hour/))

  showUser(testUser({ timeZone: 'Asia/Tokyo' }))

  expect(zoneButton()).toHaveTextContent('Asia/Tokyo')
  expect(radio(/^12-hour/)).toBeChecked()
})
