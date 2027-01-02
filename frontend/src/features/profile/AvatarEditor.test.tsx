import { onTestFinished } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useCurrentUser } from '@/api/auth'
import { setToken } from '@/api/token'
import { stubPictures } from '@/test/pictures'
import { inAnHour } from '@/test/token'
import { AvatarEditor } from './AvatarEditor'

const problem = (status: number, detail: string) => Response.json({ detail }, { status })

type Answer = Response | undefined

/** A backend with one user. `answer` can answer a request for the avatar itself, e.g. with a failure. */
function stubApi(avatarId: string | null, answer?: (method: string) => Promise<Answer> | Answer) {
  let current = avatarId
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/auth/me')) {
      return Response.json({ id: 'u1', login: 'alice', displayName: null, avatarId: current, createdAt: '' })
    }
    const method = init?.method ?? 'GET'
    const answered = await answer?.(method)
    if (answered) return answered
    if (method === 'GET') return new Response(`picture ${current}`, { headers: { 'Content-Type': 'image/png' } })
    current = method === 'PUT' ? 'uploaded' : null
    return method === 'PUT' ? Response.json({}) : new Response(null, { status: 204 })
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}

function Editor() {
  const { data: user } = useCurrentUser()
  return user && <AvatarEditor user={user} />
}

function renderEditor() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Editor />
    </QueryClientProvider>,
  )
}

const photo = new File(['bytes'], 'photo.png', { type: 'image/png' })

const changes = (fetch: ReturnType<typeof stubApi>) =>
  fetch.mock.calls.filter(([url, init]) => url === '/api/profile/avatar' && init?.method)

/** The `src` of the stub picture with this avatar id. */
const pictureOf = (avatarId: string) => `data:image/png;base64,${btoa(`picture ${avatarId}`)}`

async function choose(file: File) {
  await screen.findByRole('group', { name: 'Photo' })
  fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [file] } })
}

const cropArea = () => screen.findByRole('application', { name: 'Photo' })
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }))

beforeEach(() => {
  localStorage.clear()
  setToken('a.b.c', inAnHour())
})

test('shows the initials and offers no removal without an avatar', async () => {
  const fetch = stubApi(null)
  renderEditor()

  expect(await screen.findByText('A')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Upload photo' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument()
  expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/api/auth/me'])
})

test('loads the avatar with the token', async () => {
  stubPictures({ width: 800, height: 600 })
  const fetch = stubApi('first')
  renderEditor()

  expect(await screen.findByRole('img', { name: 'Your avatar' })).toHaveAttribute('src', pictureOf('first'))
  expect(screen.queryByText('A')).not.toBeInTheDocument()
  expect(fetch).toHaveBeenCalledWith('/api/profile/avatar', { headers: { Authorization: 'Bearer a.b.c' } })
})

test.each([
  ['another type', new File(['x'], 'notes.txt', { type: 'text/plain' }), /JPEG, PNG or WebP/],
  ['over 5 MB', new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'huge.png', { type: 'image/png' }), /5 MB/],
])('rejects a file that is %s', async (_, file, message) => {
  stubPictures({ width: 800, height: 600 })
  const fetch = stubApi(null)
  renderEditor()

  await choose(file)

  expect(await screen.findByRole('alert')).toHaveTextContent(message)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(changes(fetch)).toHaveLength(0)
})

test('rejects a file that is not a picture after all, and clears the message on the next choice', async () => {
  stubPictures({ width: 800, height: 600 })
  vi.mocked(createImageBitmap).mockRejectedValueOnce(new DOMException('', 'InvalidStateError'))
  stubApi(null)
  renderEditor()

  await choose(photo)
  expect(await screen.findByRole('alert')).toHaveTextContent(/JPEG, PNG or WebP/)

  await choose(photo)
  expect(await cropArea()).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('uploads the cropped picture and shows it in place of the old one', async () => {
  const drawImage = stubPictures({ width: 800, height: 600 })
  const fetch = stubApi('first')
  renderEditor()

  await choose(photo)
  await cropArea()
  expect(drawImage).toHaveBeenLastCalledWith(expect.anything(), 100, 0, 600, 600, 0, 0, 512, 512)
  save()

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(screen.getByRole('status')).toHaveTextContent('Photo saved.')
  const [[, init]] = changes(fetch)
  expect(init).toMatchObject({ method: 'PUT', headers: { Authorization: 'Bearer a.b.c' } })
  const file = (init!.body as FormData).get('file') as File
  expect(file.type).toBe('image/png')
  expect(file.size).toBe('cropped'.length)
  await waitFor(() =>
    expect(screen.getByRole('img', { name: 'Your avatar' })).toHaveAttribute('src', pictureOf('uploaded')),
  )
})

test('the arrow keys move the picture and the slider zooms it', async () => {
  const drawImage = stubPictures({ width: 800, height: 600 })
  stubApi(null)
  renderEditor()
  await choose(photo)
  const area = await cropArea()

  fireEvent.change(screen.getByRole('slider', { name: 'Zoom' }), { target: { value: '2' } })
  expect(drawImage).toHaveBeenLastCalledWith(expect.anything(), 250, 150, 300, 300, 0, 0, 512, 512)

  // Each press moves the picture by a twentieth of the crop area, here 15 of its pixels.
  fireEvent.keyDown(area, { key: 'ArrowRight' })
  fireEvent.keyDown(area, { key: 'ArrowUp' })
  expect(drawImage).toHaveBeenLastCalledWith(expect.anything(), 235, 165, 300, 300, 0, 0, 512, 512)
  // Other keys keep their meaning.
  expect(fireEvent.keyDown(area, { key: 'Home' })).toBe(true)
})

test('one pointer drags the picture and a second one zooms it', async () => {
  const drawImage = stubPictures({ width: 800, height: 600 })
  stubApi(null)
  renderEditor()
  await choose(photo)
  const area = await cropArea()

  // The crop area is 300px wide and shows 600 pixels of the picture.
  fireEvent.pointerMove(area, { pointerId: 1, clientX: 500, clientY: 0 })
  fireEvent.pointerDown(area, { pointerId: 1, button: 0, clientX: 100, clientY: 100 })
  fireEvent.pointerMove(area, { pointerId: 1, clientX: 110, clientY: 100 })
  expect(drawImage).toHaveBeenLastCalledWith(expect.anything(), 80, 0, 600, 600, 0, 0, 512, 512)

  // The fingers move apart evenly, so the picture is zoomed but not moved.
  fireEvent.pointerDown(area, { pointerId: 2, button: 0, clientX: 130, clientY: 100 })
  fireEvent.pointerMove(area, { pointerId: 1, clientX: 100, clientY: 100 })
  fireEvent.pointerMove(area, { pointerId: 2, clientX: 140, clientY: 100 })
  const [, x, y, size] = drawImage.mock.lastCall!
  expect(size).toBeCloseTo(300)
  expect(y).toBeCloseTo(150)
  expect(x).toBeGreaterThan(200)

  // The finger that stays down goes on dragging: a tenth of the crop area is 30 of the picture's pixels.
  fireEvent.lostPointerCapture(area, { pointerId: 1 })
  fireEvent.pointerMove(area, { pointerId: 2, clientX: 110, clientY: 100 })
  const [, draggedX, , draggedSize] = drawImage.mock.lastCall!
  expect(draggedX - x).toBeCloseTo(30)
  expect(draggedSize).toBeCloseTo(300)

  fireEvent.lostPointerCapture(area, { pointerId: 2 })
  const draws = drawImage.mock.calls.length
  fireEvent.pointerMove(area, { pointerId: 1, clientX: 0, clientY: 0 })
  expect(drawImage).toHaveBeenCalledTimes(draws)
})

test('a click moves the clicked point to the middle, but the end of a drag does not', async () => {
  const drawImage = stubPictures({ width: 800, height: 600 })
  stubApi(null)
  renderEditor()
  await choose(photo)
  const area = await cropArea()
  vi.spyOn(area, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 10, 300, 300))
  fireEvent.change(screen.getByRole('slider', { name: 'Zoom' }), { target: { value: '2' } })

  // The middle of the crop area's right edge, where the picture's pixel 550 is.
  fireEvent.pointerDown(area, { pointerId: 1, button: 0, clientX: 310, clientY: 160 })
  fireEvent.lostPointerCapture(area, { pointerId: 1 })
  fireEvent.click(area, { clientX: 310, clientY: 160 })
  expect(drawImage).toHaveBeenLastCalledWith(expect.anything(), 400, 150, 300, 300, 0, 0, 512, 512)

  // Dragged away and back.
  const draws = drawImage.mock.calls.length
  fireEvent.pointerDown(area, { pointerId: 1, button: 0, clientX: 310, clientY: 160 })
  fireEvent.pointerMove(area, { pointerId: 1, clientX: 280, clientY: 160 })
  fireEvent.pointerMove(area, { pointerId: 1, clientX: 310, clientY: 160 })
  fireEvent.lostPointerCapture(area, { pointerId: 1 })
  fireEvent.click(area, { clientX: 310, clientY: 160 })
  expect(drawImage).toHaveBeenCalledTimes(draws + 2)
  expect(drawImage).toHaveBeenLastCalledWith(expect.anything(), 400, 150, 300, 300, 0, 0, 512, 512)
})

test('cancelling the crop uploads nothing', async () => {
  stubPictures({ width: 800, height: 600 })
  const fetch = stubApi(null)
  renderEditor()
  await choose(photo)
  await cropArea()

  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(changes(fetch)).toHaveLength(0)
})

test('a failed upload stays in the dialog with its message and can be retried', async () => {
  stubPictures({ width: 800, height: 600 })
  const answers = [problem(413, 'The file is too large. The limit is 5 MB')]
  stubApi(null, () => answers.shift())
  renderEditor()
  await choose(photo)
  await cropArea()

  save()
  expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('The limit is 5 MB')

  save()
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(await screen.findByRole('img', { name: 'Your avatar' })).toBeInTheDocument()
})

test('without a connection the upload fails instead of locking the dialog', async () => {
  stubPictures({ width: 800, height: 600 })
  stubApi(null, () => Promise.reject(new TypeError('Failed to fetch')))
  renderEditor()
  await choose(photo)
  await cropArea()
  onlineManager.setOnline(false)
  onTestFinished(() => onlineManager.setOnline(true))

  save()

  expect(await screen.findByText(/Could not reach the server/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
})

test('the dialog stays open while the upload is running', async () => {
  stubPictures({ width: 800, height: 600 })
  let respond!: (response: Response) => void
  stubApi(null, () => new Promise((resolve) => (respond = resolve)))
  renderEditor()
  await choose(photo)
  const area = await cropArea()

  save()
  expect(await screen.findByRole('button', { name: 'Cancel' })).toBeDisabled()
  expect(area.closest('[inert]')).not.toBeNull()
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  expect(screen.getByRole('dialog')).toBeInTheDocument()

  respond(problem(500, 'Out of disk space'))
  expect(await screen.findByText('Out of disk space')).toBeInTheDocument()
  expect(area.closest('[inert]')).toBeNull()
})

test('removes the avatar once confirmed and moves the focus to the upload button', async () => {
  stubPictures({ width: 800, height: 600 })
  const fetch = stubApi('first')
  renderEditor()
  // Until the picture has loaded, the initials are there too.
  await screen.findByRole('img', { name: 'Your avatar' })

  fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
  const confirmation = await screen.findByRole('alertdialog', { name: 'Remove your photo?' })
  expect(changes(fetch)).toHaveLength(0)
  fireEvent.click(within(confirmation).getByRole('button', { name: 'Remove' }))

  expect(await screen.findByText('A')).toBeInTheDocument()
  expect(screen.queryByRole('img', { name: 'Your avatar' })).not.toBeInTheDocument()
  expect(changes(fetch)).toHaveLength(1)
  expect(await screen.findByText('Photo removed.')).toBeInTheDocument()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Upload photo' })).toHaveFocus())
})

test('a removed avatar does not come back while the next one loads', async () => {
  stubPictures({ width: 800, height: 600 })
  let gets = 0
  // The first avatar loads, the second one never does.
  stubApi('first', (method) => (method === 'GET' && ++gets > 1 ? new Promise<Answer>(() => {}) : undefined))
  renderEditor()
  await screen.findByRole('img', { name: 'Your avatar' })
  fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove' }))
  await screen.findByText('Photo removed.')

  await choose(photo)
  await cropArea()
  save()

  await screen.findByText('Photo saved.')
  expect(screen.getByRole('button', { name: 'Replace photo' })).toBeInTheDocument()
  expect(screen.queryByRole('img', { name: 'Your avatar' })).not.toBeInTheDocument()
  expect(screen.getByText('A')).toBeInTheDocument()
})

test('without a connection the removal fails instead of waiting for one', async () => {
  stubPictures({ width: 800, height: 600 })
  stubApi('first', (method) => (method === 'DELETE' ? Promise.reject(new TypeError('Failed to fetch')) : undefined))
  renderEditor()
  await screen.findByRole('img', { name: 'Your avatar' })
  onlineManager.setOnline(false)
  onTestFinished(() => onlineManager.setOnline(true))

  fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove' }))

  expect(await screen.findByText(/Could not reach the server/)).toBeInTheDocument()
})

test('keeps the avatar when removing it fails', async () => {
  stubPictures({ width: 800, height: 600 })
  stubApi('first', (method) => (method === 'DELETE' ? problem(500, 'Database is down') : undefined))
  renderEditor()

  fireEvent.click(await screen.findByRole('button', { name: 'Remove' }))
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('Database is down')
  expect(screen.getByRole('img', { name: 'Your avatar' })).toBeInTheDocument()
})
