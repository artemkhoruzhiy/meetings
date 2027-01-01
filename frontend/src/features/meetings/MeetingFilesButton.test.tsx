import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Meeting } from '@/api/meetings'
import type { MeetingFile } from '@/api/meetingFiles'
import { setToken } from '@/api/token'
import { stubBlobDownload } from '@/test/download'
import { FakeXhr } from '@/test/fakeXhr'
import { inAnHour } from '@/test/token'
import { testUser } from '@/test/user'
import { MeetingFilesButton } from './MeetingFilesButton'

const meeting: Meeting = {
  id: 'm1',
  title: 'Planning',
  description: null,
  startsAt: '2030-01-16T09:00:00Z',
  endsAt: '2030-01-16T10:00:00Z',
  createdAt: '2030-01-01T00:00:00Z',
  fileCount: 0,
}

const stored = (id: string, name: string, size = 2048): MeetingFile => ({
  id,
  name,
  size,
  contentType: null,
  kind: 'MATERIAL',
  uploadedAt: new Date(2030, 0, 15, 9, 5).toISOString(),
  status: 'READY',
  detectedContentType: null,
  durationMs: null,
  pageCount: null,
  failureReason: null,
})

/** The files the fake backend lists for the meeting; tests add to it to simulate finished uploads. */
let serverFiles: MeetingFile[]
let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  localStorage.clear()
  FakeXhr.reset()
  vi.stubGlobal('XMLHttpRequest', FakeXhr)
  serverFiles = []
  fetchMock = vi.fn(async (url: string) => {
    if (url === '/api/meetings/m1/files') return new Response(JSON.stringify(serverFiles), { status: 200 })
    if (url.endsWith('/content')) return new Response('content', { status: 200 })
    return new Response(null, { status: 404 })
  })
  vi.stubGlobal('fetch', fetchMock)
})

function renderButton() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MeetingFilesButton meeting={meeting} />
    </QueryClientProvider>,
  )
}

async function openDialog() {
  fireEvent.click(screen.getByRole('button', { name: 'Files for Planning' }))
  return screen.findByRole('dialog')
}

function chooseFiles(dialog: HTMLElement, ...names: string[]) {
  const input = dialog.querySelector<HTMLInputElement>('input[type=file]')!
  fireEvent.change(input, { target: { files: names.map((n) => new File(['x'], n)) } })
}

test('opens a dialog that lists the meeting files', async () => {
  serverFiles = [stored('f1', 'agenda.pdf', 1536), { ...stored('f2', 'call.mp4'), status: 'PROCESSING' }]
  renderButton()

  const dialog = await openDialog()

  expect(within(dialog).getByRole('heading', { name: 'Files' })).toBeInTheDocument()
  expect(await within(dialog).findByRole('link', { name: 'Download agenda.pdf' })).toBeInTheDocument()
  const rows = within(dialog).getAllByRole('listitem')
  expect(rows.map((r) => r.textContent)).toEqual([
    'agenda.pdf1.5 kB · 15 Jan 2030, 09:05 · MaterialReadyDelete',
    'call.mp42 kB · 15 Jan 2030, 09:05 · MaterialProcessingDelete',
  ])
})

test('says when the meeting has no files', async () => {
  renderButton()

  const dialog = await openDialog()

  expect(await within(dialog).findByText('No files yet.')).toBeInTheDocument()
})

test('uploads each selected file with its own progress, three at a time, and lists them when done', async () => {
  renderButton()
  const dialog = await openDialog()
  await within(dialog).findByText('No files yet.')

  chooseFiles(dialog, 'a.pdf', 'b.pdf', 'c.pdf', 'd.pdf')

  const bars = ['a.pdf', 'b.pdf', 'c.pdf', 'd.pdf'].map((name) => within(dialog).getByRole('progressbar', { name }))
  expect(bars.map((b) => b.getAttribute('aria-valuenow'))).toEqual(['0', '0', '0', '0'])
  expect(FakeXhr.requests.map((r) => r.file?.name)).toEqual(['a.pdf', 'b.pdf', 'c.pdf'])
  expect(within(bars[3]).getByText('Waiting')).toBeInTheDocument()

  act(() => FakeXhr.requests[0].progress(50, 100))
  expect(within(dialog).getByRole('progressbar', { name: 'a.pdf' })).toHaveAttribute('aria-valuenow', '50')

  serverFiles = [stored('fa', 'a.pdf')]
  act(() => FakeXhr.requests[0].respond(201, serverFiles[0]))

  expect(await within(dialog).findByRole('link', { name: 'Download a.pdf' })).toBeInTheDocument()
  expect(within(dialog).queryByRole('progressbar', { name: 'a.pdf' })).not.toBeInTheDocument()
  // The finished upload frees a slot for the queued one.
  expect(FakeXhr.requests.map((r) => r.file?.name)).toEqual(['a.pdf', 'b.pdf', 'c.pdf', 'd.pdf'])
})

test('shows why an upload failed and lets it be dismissed', async () => {
  renderButton()
  const dialog = await openDialog()
  chooseFiles(dialog, 'big.mp4')

  act(() => FakeXhr.requests[0].respond(413, { status: 413, detail: 'The file is larger than 100 MB' }))

  expect(await within(dialog).findByRole('alert')).toHaveTextContent(
    "Couldn't upload big.mp4The file is larger than 100 MB",
  )
  fireEvent.click(within(dialog).getByRole('button', { name: 'Dismiss' }))
  expect(within(dialog).queryByText(/big\.mp4/)).not.toBeInTheDocument()
})

test('keeps showing upload progress after the dialog is closed and reopened', async () => {
  renderButton()
  let dialog = await openDialog()
  chooseFiles(dialog, 'call.mp4')
  act(() => FakeXhr.requests[0].progress(30, 100))

  fireEvent.keyDown(dialog, { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(screen.getByRole('button', { name: 'Files for Planning' })).toHaveTextContent('uploading')

  dialog = await openDialog()
  expect(within(dialog).getByRole('progressbar', { name: 'call.mp4' })).toHaveAttribute('aria-valuenow', '30')
})

test('clicking a file downloads it under its original name', async () => {
  serverFiles = [stored('f1', 'Отчёт за квартал.pdf')]
  const saved = stubBlobDownload()
  renderButton()
  const dialog = await openDialog()

  fireEvent.click(await within(dialog).findByRole('link', { name: 'Download Отчёт за квартал.pdf' }))

  await waitFor(() => expect(saved.map((s) => s.name)).toEqual(['Отчёт за квартал.pdf']))
  expect(fetchMock).toHaveBeenCalledWith('/api/meetings/m1/files/f1/content', expect.anything())
})

test('says why a download failed', async () => {
  serverFiles = [stored('f1', 'agenda.pdf')]
  fetchMock.mockImplementation(async (url: string) =>
    url.endsWith('/content')
      ? new Response(JSON.stringify({ status: 404, detail: 'File not found' }), { status: 404 })
      : new Response(JSON.stringify(serverFiles), { status: 200 }),
  )
  renderButton()
  const dialog = await openDialog()

  fireEvent.click(await within(dialog).findByRole('link', { name: 'Download agenda.pdf' }))

  expect(await within(dialog).findByRole('alert')).toHaveTextContent("Couldn't download agenda.pdfFile not found")
})

test('rejects a file that is too large or of an unsupported type, and still uploads the others', async () => {
  renderButton()
  const dialog = await openDialog()
  await within(dialog).findByText('No files yet.')
  const input = dialog.querySelector<HTMLInputElement>('input[type=file]')!
  const big = new File(['x'], 'huge.mp4')
  Object.defineProperty(big, 'size', { value: 120 * 1024 * 1024 })

  fireEvent.change(input, { target: { files: [big, new File(['x'], 'setup.exe'), new File(['x'], 'agenda.PDF')] } })

  const alerts = within(dialog).getAllByRole('alert')
  expect(alerts.map((a) => a.textContent)).toEqual([
    "Didn't upload huge.mp4The file is 120 MB, over the 100 MB limit.Dismiss",
    "Didn't upload setup.exeThis type isn't supported. Supported types: MP4, WebM, MOV, MP3, M4A, WAV, PDF, DOCX, PPTX, XLSX, TXT, Markdown, PNG, JPEG.Dismiss",
  ])
  expect(FakeXhr.requests.map((r) => r.file?.name)).toEqual(['agenda.PDF'])

  fireEvent.click(within(alerts[0]).getByRole('button', { name: 'Dismiss' }))
  expect(within(dialog).queryByText(/huge\.mp4/)).not.toBeInTheDocument()
})

test('shows each file kind', async () => {
  serverFiles = [{ ...stored('f1', 'call.mp4'), kind: 'RECORDING' }, stored('f2', 'agenda.pdf')]
  renderButton()
  const dialog = await openDialog()

  await within(dialog).findByRole('link', { name: 'Download call.mp4' })

  expect(within(dialog).getByText(/Recording/)).toBeInTheDocument()
  expect(within(dialog).getByText(/Material/)).toBeInTheDocument()
})

describe('deleting a file', () => {
  beforeEach(() => {
    serverFiles = [stored('f1', 'agenda.pdf'), stored('f2', 'notes.txt')]
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === 'DELETE') {
        serverFiles = serverFiles.filter((f) => !url.endsWith(`/${f.id}`))
        return new Response(null, { status: 204 })
      }
      return new Response(JSON.stringify(serverFiles), { status: 200 })
    })
  })

  test('asks for confirmation, then removes the file from the list', async () => {
    renderButton()
    const dialog = await openDialog()
    await within(dialog).findByRole('link', { name: 'Download agenda.pdf' })

    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete agenda.pdf' }))
    const confirm = await screen.findByRole('alertdialog')
    expect(confirm).toHaveTextContent('agenda.pdf will be deleted for good.')
    expect(fetchMock).not.toHaveBeenCalledWith(
      expect.stringContaining('/f1'),
      expect.objectContaining({ method: 'DELETE' }),
    )
    fireEvent.click(within(confirm).getByRole('button', { name: 'Delete file' }))

    await waitFor(() =>
      expect(within(dialog).queryByRole('link', { name: 'Download agenda.pdf' })).not.toBeInTheDocument(),
    )
    expect(within(dialog).getByRole('link', { name: 'Download notes.txt' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('/api/meetings/m1/files/f1', expect.objectContaining({ method: 'DELETE' }))
  })

  test('keeps the file when the confirmation is cancelled', async () => {
    renderButton()
    const dialog = await openDialog()
    await within(dialog).findByRole('link', { name: 'Download agenda.pdf' })

    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete agenda.pdf' }))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancel' }))

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(within(dialog).getByRole('link', { name: 'Download agenda.pdf' })).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ method: 'DELETE' }))
  })

  test('says why a delete failed', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      init?.method === 'DELETE'
        ? new Response(JSON.stringify({ status: 404, detail: 'File not found' }), { status: 404 })
        : new Response(JSON.stringify(serverFiles), { status: 200 }),
    )
    renderButton()
    const dialog = await openDialog()
    await within(dialog).findByRole('link', { name: 'Download agenda.pdf' })

    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete agenda.pdf' }))
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete file' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent("Couldn't delete agenda.pdfFile not found")
  })
})

describe('processing status and metadata', () => {
  test('shows type, length and page count for ready files', async () => {
    serverFiles = [
      { ...stored('f1', 'agenda.pdf'), detectedContentType: 'application/pdf', pageCount: 12 },
      { ...stored('f2', 'call.mp4'), kind: 'RECORDING', detectedContentType: 'video/mp4', durationMs: 3_723_000 },
    ]
    renderButton()

    const dialog = await openDialog()

    await within(dialog).findByRole('link', { name: 'Download agenda.pdf' })
    const rows = within(dialog)
      .getAllByRole('listitem')
      .map((r) => r.textContent)
    expect(rows).toEqual([
      'agenda.pdf2 kB · 15 Jan 2030, 09:05 · Material · PDF · 12 pagesReadyDelete',
      'call.mp42 kB · 15 Jan 2030, 09:05 · Recording · MP4 · 1 h 2 minReadyDelete',
    ])
  })

  test('shows why a file failed and keeps its Delete action', async () => {
    serverFiles = [
      {
        ...stored('f1', 'fake.mp4'),
        kind: 'RECORDING',
        status: 'FAILED',
        failureReason: "The file's content does not match a supported format",
      },
    ]
    renderButton()

    const dialog = await openDialog()

    expect(await within(dialog).findByText("The file's content does not match a supported format")).toBeInTheDocument()
    expect(within(dialog).getByText('Failed')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Delete fake.mp4' })).toBeEnabled()
  })

  test('polls while a file is processing, then shows it ready and stops polling', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      serverFiles = [{ ...stored('f1', 'call.mp4'), kind: 'RECORDING', status: 'PROCESSING' }]
      renderButton()
      const dialog = await openDialog()
      expect(await within(dialog).findByText('Processing')).toBeInTheDocument()
      const listCalls = () => fetchMock.mock.calls.filter(([url]) => url === '/api/meetings/m1/files').length
      const before = listCalls()

      serverFiles = [
        { ...stored('f1', 'call.mp4'), kind: 'RECORDING', detectedContentType: 'video/mp4', durationMs: 65_000 },
      ]
      await act(() => vi.advanceTimersByTimeAsync(2100))

      expect(await within(dialog).findByText('Ready')).toBeInTheDocument()
      expect(within(dialog).getByText(/1 min 5 s/)).toBeInTheDocument()
      expect(listCalls()).toBeGreaterThan(before)

      const after = listCalls()
      await act(() => vi.advanceTimersByTimeAsync(10_000))
      expect(listCalls()).toBe(after)
    } finally {
      vi.useRealTimers()
    }
  })
})

test('shows upload times in the zone and format of the account', async () => {
  setToken('a.b.c', inAnHour())
  serverFiles = [{ ...stored('f1', 'agenda.pdf'), uploadedAt: '2030-01-15T12:00:00Z' }]
  fetchMock.mockImplementation(async (url: string) =>
    Response.json(
      url.endsWith('/auth/me') ? testUser({ timeZone: 'Asia/Tokyo', timeFormat: 'TWELVE_HOUR' }) : serverFiles,
    ),
  )
  renderButton()

  const dialog = await openDialog()

  expect(await within(dialog).findByText('15 Jan 2030, 9:00 pm')).toBeInTheDocument()
})

test('shows an error instead of loading forever when the time settings fail to load', async () => {
  setToken('a.b.c', inAnHour())
  serverFiles = [stored('f1', 'agenda.pdf')]
  fetchMock.mockImplementation(async (url: string) =>
    url.endsWith('/auth/me')
      ? Response.json({ detail: 'Database is down' }, { status: 500 })
      : Response.json(serverFiles),
  )
  renderButton()

  const dialog = await openDialog()

  expect(await within(dialog).findByText('Database is down')).toBeInTheDocument()
  expect(within(dialog).queryByLabelText('Loading files')).not.toBeInTheDocument()
})
