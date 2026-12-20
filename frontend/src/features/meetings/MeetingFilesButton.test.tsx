import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Meeting } from '@/api/meetings'
import type { MeetingFile } from '@/api/meetingFiles'
import { stubBlobDownload } from '@/test/download'
import { FakeXhr } from '@/test/fakeXhr'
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
    'agenda.pdf1.5 kB · 15 Jan 2030, 09:05Ready',
    'call.mp42 kB · 15 Jan 2030, 09:05Processing',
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
