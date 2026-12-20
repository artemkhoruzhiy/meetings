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
  ).toEqual(['Lunch13:00–14:00FilesDelete', 'Deploy23:00 – 16 Jan, 01:00FilesDelete'])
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

describe('deleting a meeting', () => {
  const meeting = (fileCount: number): Meeting => ({
    id: 'm1',
    title: 'Planning',
    description: null,
    startsAt: new Date(2030, 0, 15, 13).toISOString(),
    endsAt: new Date(2030, 0, 15, 14).toISOString(),
    createdAt: new Date(2030, 0, 1).toISOString(),
    fileCount,
  })

  function renderPage(fetchMock: ReturnType<typeof vi.fn>) {
    vi.stubGlobal('fetch', fetchMock)
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MeetingsPage />
      </QueryClientProvider>,
    )
  }

  const deletes = (fetchMock: ReturnType<typeof vi.fn>) =>
    fetchMock.mock.calls.filter(([, init]) => init?.method === 'DELETE')

  test.each([
    [0, 'Planning will be deleted for good.'],
    [1, 'Planning will be deleted for good, together with its file.'],
    [3, 'Planning will be deleted for good, together with its 3 files.'],
  ])('confirms with %i files and removes the meeting from the list', async (fileCount, message) => {
    let meetings = [meeting(fileCount)]
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'DELETE') {
        meetings = []
        return new Response(null, { status: 204 })
      }
      return new Response(JSON.stringify(meetings), { status: 200 })
    })
    renderPage(fetchMock)

    fireEvent.click(await screen.findByRole('button', { name: 'Delete Planning' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText(message)).toBeInTheDocument()
    expect(deletes(fetchMock)).toHaveLength(0)

    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete meeting' }))

    await waitFor(() => expect(screen.queryByText('Planning')).not.toBeInTheDocument())
    expect(deletes(fetchMock).map(([url]) => url)).toEqual(['/api/meetings/m1'])
  })

  test('cancelling changes nothing', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify([meeting(2)]), { status: 200 }))
    renderPage(fetchMock)

    fireEvent.click(await screen.findByRole('button', { name: 'Delete Planning' }))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancel' }))

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(deletes(fetchMock)).toHaveLength(0)
    expect(screen.getByText('Planning')).toBeInTheDocument()
  })

  test('closes the open Files dialog along with the meeting', async () => {
    let meetings = [meeting(1)]
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'DELETE') {
        meetings = []
        return new Response(null, { status: 204 })
      }
      return new Response(JSON.stringify(url.endsWith('/files') ? [] : meetings), { status: 200 })
    })
    renderPage(fetchMock)
    fireEvent.click(await screen.findByRole('button', { name: 'Files for Planning' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    // The files dialog is modal, so drive the delete through the button itself, as a keyboard shortcut or script could.
    fireEvent.click(screen.getByRole('button', { name: 'Delete Planning', hidden: true }))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete meeting' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  test("shows the backend's reason when the delete fails and keeps the meeting", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === 'DELETE'
        ? new Response(JSON.stringify({ detail: 'Meeting is locked' }), {
            status: 409,
            headers: { 'Content-Type': 'application/problem+json' },
          })
        : new Response(JSON.stringify([meeting(0)]), { status: 200 }),
    )
    renderPage(fetchMock)

    fireEvent.click(await screen.findByRole('button', { name: 'Delete Planning' }))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete meeting' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("Couldn't delete Planning")
    expect(alert).toHaveTextContent('Meeting is locked')
    expect(screen.getByText('Planning')).toBeInTheDocument()
  })
})
