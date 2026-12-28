import { fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { Layout } from '@/app/Layout'
import { RequireAuth } from '@/app/RequireAuth'
import { getToken, setToken } from '@/api/token'
import type { Meeting } from '@/api/meetings'
import { HomePage } from './HomePage'
import { upcomingMeetings } from '@/features/meetings/upcoming'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const hour = 3600_000

function meeting(id: string, startOffsetHours: number, title = `Meeting ${id}`): Meeting {
  const start = Date.now() + startOffsetHours * hour
  return {
    id,
    title,
    description: null,
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(start + hour).toISOString(),
    createdAt: new Date().toISOString(),
    fileCount: 0,
  }
}

function stubApi(meetings: Meeting[] | Response, displayName: string | null = null) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url.endsWith('/auth/me')) {
        return Promise.resolve(
          json({ id: 'u1', login: 'alice@example.com', displayName, createdAt: '2026-01-01T00:00:00Z' }),
        )
      }
      return Promise.resolve(Array.isArray(meetings) ? json(meetings) : meetings)
    }),
  )
}

function renderHome() {
  const router = createMemoryRouter(
    [
      { path: '/login', element: <p>Login page</p> },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <Layout />,
            children: [
              { index: true, element: <HomePage /> },
              { path: '/meetings', element: <p>Meetings page</p> },
            ],
          },
        ],
      },
    ],
    { initialEntries: ['/'] },
  )
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  localStorage.clear()
  setToken('a.b.c', new Date(Date.now() + hour).toISOString())
})

test('requires login', async () => {
  localStorage.clear()
  renderHome()

  expect(await screen.findByText('Login page')).toBeInTheDocument()
})

test('greets the user by login', async () => {
  stubApi([])
  renderHome()

  expect(await screen.findByRole('heading', { level: 1, name: 'alice@example.com' })).toBeInTheDocument()
  expect(screen.getByText('Welcome back')).toBeInTheDocument()
})

test('greets the user by the display name when there is one', async () => {
  stubApi([], 'Ada Lovelace')
  renderHome()

  expect(await screen.findByRole('heading', { level: 1, name: 'Ada Lovelace' })).toBeInTheDocument()
})

test('shows a message instead of zero when nothing is scheduled', async () => {
  stubApi([meeting('past', -5)])
  renderHome()

  expect(await screen.findByText('None scheduled')).toBeInTheDocument()
  expect(screen.getByText('Your schedule is clear')).toBeInTheDocument()
  expect(screen.queryByText('0')).not.toBeInTheDocument()
  expect(screen.queryByText('Meeting past')).not.toBeInTheDocument()
})

test('shows the count and the three soonest upcoming meetings', async () => {
  stubApi([meeting('d', 48), meeting('b', 2), meeting('past', -3), meeting('a', 1), meeting('c', 24)])
  renderHome()

  const list = await screen.findByRole('list', { name: 'Next up' })
  const items = within(list).getAllByRole('listitem')
  expect(items).toHaveLength(3)
  ;['Meeting a', 'Meeting b', 'Meeting c'].forEach((title, i) =>
    expect(within(items[i]).getByText(title)).toBeInTheDocument(),
  )
  expect(screen.getByText('4')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'View all 4' })).toHaveAttribute('href', '/meetings')
})

test('marks a meeting in progress', async () => {
  stubApi([meeting('live', -0.5, 'Standup')])
  renderHome()

  expect(await screen.findByText('Standup')).toBeInTheDocument()
  expect(screen.getByText('Now')).toBeInTheDocument()
})

test('links to the create meeting form', async () => {
  stubApi([])
  renderHome()

  expect(await screen.findByRole('link', { name: 'New meeting' })).toHaveAttribute('href', '/meetings#new-meeting')
})

test('shows an error when meetings fail to load', async () => {
  stubApi(json({ detail: 'Database is down' }, 500))
  renderHome()

  expect(await screen.findByText("Couldn't load your meetings")).toBeInTheDocument()
  expect(screen.getByText('Database is down')).toBeInTheDocument()
})

test('logs out', async () => {
  stubApi([])
  renderHome()

  fireEvent.click(await screen.findByRole('button', { name: 'Log out' }))

  expect(await screen.findByText('Login page')).toBeInTheDocument()
  expect(getToken()).toBeNull()
})

test('upcomingMeetings keeps meetings in progress and sorts by start', () => {
  const now = Date.now()
  const result = upcomingMeetings([meeting('later', 3), meeting('ended', -2), meeting('live', -0.5)], now)
  expect(result.map((m) => m.id)).toEqual(['live', 'later'])
})
