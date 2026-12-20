import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Meeting } from '@/api/meetings'
import { MeetingsPage } from './MeetingsPage'

// Ended meetings are hidden, so pin the clock: fixed dates in the fixtures must stay in the future.
beforeEach(() => vi.useFakeTimers({ now: new Date(2030, 0, 15, 12, 0), toFake: ['Date'] }))
afterEach(() => vi.useRealTimers())

test('renders meetings returned by the API', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify([
          {
            id: '1',
            title: 'Standup',
            description: null,
            startsAt: '2030-01-16T09:00:00Z',
            endsAt: '2030-01-16T09:15:00Z',
            createdAt: '2029-12-31T00:00:00Z',
            fileCount: 0,
          } satisfies Meeting,
        ]),
        { status: 200 },
      ),
    ),
  )

  render(
    <QueryClientProvider client={new QueryClient()}>
      <MeetingsPage />
    </QueryClientProvider>,
  )

  expect(await screen.findByText('Standup')).toBeInTheDocument()
})

test('splits upcoming meetings by day and hides ended ones', async () => {
  const at = (day: number, h: number) => new Date(2030, 0, day, h).toISOString()
  const m = (id: string, day: number, h: number, endDay = day, endH = h + 1): Meeting => ({
    id,
    title: id,
    description: null,
    startsAt: at(day, h),
    endsAt: at(endDay, endH),
    createdAt: at(1, 0),
    fileCount: 0,
  })
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify([
            m('Ended', 15, 8),
            m('Lunch', 15, 13),
            m('Deploy', 15, 23, 16, 1),
            m('Retro', 16, 10),
            m('Demo', 20, 9),
          ]),
          { status: 200 },
        ),
      ),
  )

  render(
    <QueryClientProvider client={new QueryClient()}>
      <MeetingsPage />
    </QueryClientProvider>,
  )

  const today = await screen.findByRole('region', { name: /^Today/ })
  expect(
    within(today)
      .getAllByRole('listitem')
      .map((li) => li.textContent),
  ).toEqual(['Lunch13:00–14:00Files', 'Deploy23:00 – 16 Jan, 01:00Files'])
  expect(within(screen.getByRole('region', { name: /^Tomorrow/ })).getByText('Retro')).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Sunday 20 January' })).toBeInTheDocument()
  expect(screen.queryByText('Ended')).not.toBeInTheDocument()
})

test('shows each meeting’s file count and updates it after a file is deleted', async () => {
  const meeting: Meeting = {
    id: 'm1',
    title: 'Planning',
    description: null,
    startsAt: new Date(2030, 0, 15, 13).toISOString(),
    endsAt: new Date(2030, 0, 15, 14).toISOString(),
    createdAt: new Date(2030, 0, 1).toISOString(),
    fileCount: 2,
  }
  const file = (id: string, name: string) => ({
    id,
    name,
    size: 10,
    contentType: null,
    kind: 'MATERIAL',
    uploadedAt: new Date(2030, 0, 15, 9).toISOString(),
    status: 'READY',
    detectedContentType: null,
    durationMs: null,
    pageCount: null,
    failureReason: null,
  })
  const files = [file('f1', 'a.pdf'), file('f2', 'b.pdf')]
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'DELETE') {
        files.shift()
        meeting.fileCount = files.length
        return new Response(null, { status: 204 })
      }
      return new Response(JSON.stringify(url.endsWith('/files') ? files : [meeting]), { status: 200 })
    }),
  )
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MeetingsPage />
    </QueryClientProvider>,
  )
  expect(await screen.findByText(/2 files/)).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Files for Planning' }))
  const dialog = await screen.findByRole('dialog')
  fireEvent.click(await within(dialog).findByRole('button', { name: 'Delete a.pdf' }))
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete file' }))

  await waitFor(() => expect(screen.getByText(/· 1 file$/)).toBeInTheDocument())
})
