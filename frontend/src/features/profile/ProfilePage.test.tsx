import { onTestFinished } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { setToken } from '@/api/token'
import { inAnHour } from '@/test/token'
import { testUser } from '@/test/user'
import { ProfilePage } from './ProfilePage'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const user = testUser()

/** Answers `/auth/me` with the current user and `PUT /profile` with `save`. */
function stubApi(save: (displayName: string) => Response, current = user) {
  let me = current
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    if (!url.endsWith('/profile')) return json(me)
    const response = save(JSON.parse(String(init?.body)).displayName)
    if (response.ok) me = await response.clone().json()
    return response
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ProfilePage />
    </QueryClientProvider>,
  )
}

const nameField = () => screen.findByLabelText(/^Display name/)
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }))

beforeEach(() => {
  localStorage.clear()
  setToken('a.b.c', inAnHour())
})

test('shows the login read-only and the current display name', async () => {
  stubApi(() => json(user), { ...user, displayName: 'Ada' })
  renderPage()

  expect(await nameField()).toHaveValue('Ada')
  expect(screen.getByLabelText(/^Login/)).toHaveValue('alice')
  expect(screen.getByLabelText(/^Login/)).toHaveAttribute('readonly')
})

test('saves the display name and shows it as the backend stored it', async () => {
  const fetch = stubApi((name) => json({ ...user, displayName: name.trim() }))
  renderPage()

  fireEvent.change(await nameField(), { target: { value: '  Ada Lovelace  ' } })
  save()

  expect(await screen.findByText('Display name saved.')).toBeInTheDocument()
  expect(await nameField()).toHaveValue('Ada Lovelace')
  expect(fetch).toHaveBeenCalledWith(
    '/api/profile',
    expect.objectContaining({ method: 'PUT', body: JSON.stringify({ displayName: '  Ada Lovelace  ' }) }),
  )
  // The cached user is refetched, so the next visit doesn't show the old name.
  await waitFor(() => expect(fetch.mock.calls.filter(([url]) => url === '/api/auth/me')).toHaveLength(2))
})

test('empties the field when the name is cleared', async () => {
  stubApi(() => json(user), { ...user, displayName: 'Ada' })
  renderPage()

  fireEvent.change(await nameField(), { target: { value: '   ' } })
  save()

  expect(await screen.findByText('Display name saved.')).toBeInTheDocument()
  expect(await nameField()).toHaveValue('')
})

test('shows a validation error under the field', async () => {
  const message = 'Display name must be at most 50 characters'
  stubApi(() => json({ detail: 'Invalid request', errors: { displayName: message } }, 400))
  renderPage()

  fireEvent.change(await nameField(), { target: { value: 'a'.repeat(51) } })
  save()

  await waitFor(async () => expect(await nameField()).toHaveAccessibleDescription(expect.stringContaining(message)))
  expect(screen.queryByText('Display name saved.')).not.toBeInTheDocument()
})

test('shows other failures for the whole form', async () => {
  stubApi(() => json({ detail: 'Database is down' }, 500))
  renderPage()

  await nameField()
  save()

  expect(await screen.findByRole('alert')).toHaveTextContent('Database is down')
})

test('without a connection the save fails instead of locking the form', async () => {
  stubApi(() => {
    throw new TypeError('Failed to fetch')
  })
  renderPage()
  await nameField()
  onlineManager.setOnline(false)
  onTestFinished(() => onlineManager.setOnline(true))

  save()

  expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server')
  expect(await nameField()).not.toHaveAttribute('readonly')
})

test('shows an error when the profile fails to load', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ detail: 'Database is down' }, 500)))
  renderPage()

  expect(await screen.findByText("Couldn't load your profile")).toBeInTheDocument()
  expect(screen.getByText('Database is down')).toBeInTheDocument()
})
