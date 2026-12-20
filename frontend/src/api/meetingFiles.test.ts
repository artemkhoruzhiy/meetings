import { FakeXhr } from '@/test/fakeXhr'
import { ApiError } from './client'
import { inAnHour } from '@/test/token'
import { fetchMeetingFileContent, type MeetingFile, uploadMeetingFile } from './meetingFiles'
import { getToken, setToken } from './token'
const stored: MeetingFile = {
  id: 'f1',
  name: 'notes.pdf',
  size: 3,
  contentType: 'application/pdf',
  kind: 'MATERIAL',
  uploadedAt: '2030-01-15T10:00:00Z',
  status: 'READY',
  detectedContentType: null,
  durationMs: null,
  pageCount: null,
  failureReason: null,
}

beforeEach(() => {
  localStorage.clear()
  FakeXhr.reset()
  vi.stubGlobal('XMLHttpRequest', FakeXhr)
})

test('uploads the file as multipart with the bearer token and reports progress', async () => {
  setToken('abc.def.ghi', inAnHour())
  const file = new File(['abc'], 'notes.pdf', { type: 'application/pdf' })
  const onProgress = vi.fn()

  const result = uploadMeetingFile('m1', file, onProgress)
  const [xhr] = FakeXhr.requests
  xhr.progress(1, 4)
  xhr.respond(201, stored)

  await expect(result).resolves.toEqual(stored)
  expect(xhr.method).toBe('POST')
  expect(xhr.url).toBe('/api/meetings/m1/files')
  expect(xhr.headers).toEqual({ Authorization: 'Bearer abc.def.ghi' })
  expect(xhr.file).toBe(file)
  expect(onProgress).toHaveBeenCalledWith(0.25)
})

test("rejects with the problem's detail", async () => {
  const result = uploadMeetingFile('m1', new File(['x'], 'a.txt'))
  FakeXhr.requests[0].respond(404, { status: 404, detail: 'Meeting not found' })

  await expect(result).rejects.toEqual(new ApiError(404, 'Meeting not found'))
})

test('drops the token when the backend rejects it', async () => {
  setToken('revoked.token.value', inAnHour())

  const result = uploadMeetingFile('m1', new File(['x'], 'a.txt'))
  FakeXhr.requests[0].respond(401, { status: 401, detail: 'Invalid or expired bearer token' })

  await expect(result).rejects.toBeInstanceOf(ApiError)
  expect(getToken()).toBeNull()
})

test('rejects when the request never reaches the server', async () => {
  const result = uploadMeetingFile('m1', new File(['x'], 'a.txt'))
  FakeXhr.requests[0].fail()

  await expect(result).rejects.toMatchObject({ status: 0, message: expect.stringMatching(/didn't reach the server/) })
})

test('fetches the content with the token', async () => {
  setToken('abc.def.ghi', inAnHour())
  const fetchMock = vi.fn().mockResolvedValue(new Response('abc', { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)

  const blob = await fetchMeetingFileContent('m1', 'f1')

  expect(await blob.text()).toBe('abc')
  expect(fetchMock).toHaveBeenCalledWith('/api/meetings/m1/files/f1/content', {
    headers: { Authorization: 'Bearer abc.def.ghi' },
  })
})
