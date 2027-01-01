import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { Layout } from '@/app/Layout'
import { RequireAuth } from '@/app/RequireAuth'
import { getToken, setToken } from '@/api/token'
import type { Meeting } from '@/api/meetings'
import { inAnHour } from '@/test/token'
import { testUser } from '@/test/user'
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

describe('time settings of the account', () => {
  // 01:05 on 16 January in Tokyo, and still 15 January in UTC and to the west of it.
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2030-01-15T16:05:00Z'), toFake: ['Date'] })
    setToken('a.b.c', inAnHour())
  })
  afterEach(() => vi.useRealTimers())

  const at = (id: string, startsAt: string, endsAt: string): Meeting => ({ ...meeting(id, 0), startsAt, endsAt })

  function stubMe(me: () => Promise<Response>, meetings: Meeting[]) {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => (url.endsWith('/auth/me') ? me() : Promise.resolve(json(meetings)))),
    )
  }

  test('apply to the days, dates and times of the next meetings', async () => {
    stubMe(
      async () => json(testUser({ timeZone: 'Asia/Tokyo', timeFormat: 'TWELVE_HOUR' })),
      [
        at('a', '2030-01-16T12:00:00Z', '2030-01-16T13:30:00Z'),
        at('b', '2030-01-16T14:00:00Z', '2030-01-16T16:00:00Z'),
        at('c', '2030-01-31T15:00:00Z', '2030-01-31T16:00:00Z'),
      ],
    )
    renderHome()

    const items = within(await screen.findByRole('list', { name: 'Next up' })).getAllByRole('listitem')
    expect(items.map((li) => li.textContent)).toEqual([
      'Jan16Meeting aToday, 9:00 pm – 10:30 pm',
      'Jan16Meeting bToday, 11:00 pm – Tomorrow, 1:00 am',
      // The comma after the weekday depends on the version of ICU.
      expect.stringMatching(/^Feb1Meeting cFri,? 1 Feb, 12:00 am – 1:00 am$/),
    ])
  })

  test('no meeting is listed until the settings have loaded', async () => {
    let respond!: (response: Response) => void
    stubMe(
      () => new Promise((resolve) => (respond = resolve)),
      [at('a', '2030-01-16T12:00:00Z', '2030-01-16T13:30:00Z')],
    )
    renderHome()

    // The number of meetings doesn't depend on the zone.
    expect(await screen.findByText('1')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Loading meetings' })).toBeInTheDocument()
    expect(screen.queryByText('Meeting a')).not.toBeInTheDocument()

    await act(async () => respond(json(testUser({ timeZone: 'Asia/Tokyo' }))))

    expect(await screen.findByText(/21:00/)).toBeInTheDocument()
  })

  test('an error replaces the meetings when the settings fail to load', async () => {
    stubMe(
      async () => json({ detail: 'Database is down' }, 500),
      [at('a', '2030-01-16T12:00:00Z', '2030-01-16T13:30:00Z')],
    )
    renderHome()

    expect(await screen.findByText("Couldn't load your time settings")).toBeInTheDocument()
    expect(screen.getByText('Database is down')).toBeInTheDocument()
    expect(screen.queryByText('Meeting a')).not.toBeInTheDocument()
  })
})
