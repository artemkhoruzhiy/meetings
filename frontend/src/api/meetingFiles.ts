import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { saveFile } from '@/lib/saveFile'
import { meetingKeys } from './meetings'
import { api, apiFetch, ApiError, authHeaders, toApiError } from './client'
import { getToken } from './token'

// Mirrors MeetingFileDtos on the backend. Replace with generated types once OpenAPI codegen is set up.
export type MeetingFileStatus = 'PROCESSING' | 'READY' | 'FAILED'

export type MeetingFileKind = 'RECORDING' | 'MATERIAL'

export interface MeetingFile {
  id: string
  /** The original file name, as uploaded. */
  name: string
  /** In bytes. */
  size: number
  /** The type the browser declared on upload, or null if it sent none. */
  contentType: string | null
  /** Null only for a file uploaded before types were checked, whose type isn't supported. */
  kind: MeetingFileKind | null
  uploadedAt: string
  status: MeetingFileStatus
  /** The type found in the file's bytes; null until the file is READY. */
  detectedContentType: string | null
  /** Length of a recording in milliseconds; null if not a recording or the file doesn't say. */
  durationMs: number | null
  /** Pages of a PDF; null for other files. */
  pageCount: number | null
  /** Why the file is FAILED, worded for the user; null otherwise. */
  failureReason: string | null
}

export const meetingFileKeys = {
  list: (meetingId: string) => ['meetingFiles', meetingId] as const,
}

/** How often the file list is refetched while a file is still being processed. */
const PROCESSING_POLL_MS = 2000

/**
 * The meeting's files, newest first. With `poll`, refetches every couple of seconds while any file is
 * `PROCESSING` and stops once none is (polling rather than WebSocket, which has no authentication yet).
 */
export function useMeetingFiles(meetingId: string, { poll = false }: { poll?: boolean } = {}) {
  return useQuery({
    queryKey: meetingFileKeys.list(meetingId),
    queryFn: () => api<MeetingFile[]>(`/meetings/${meetingId}/files`),
    refetchInterval: poll
      ? (query) => (query.state.data?.some((f) => f.status === 'PROCESSING') ? PROCESSING_POLL_MS : false)
      : false,
  })
}

/**
 * Uploads one file. Uses XMLHttpRequest rather than `api()` because `fetch` has no upload progress events. The
 * `File` goes into the form as is, so the browser streams it from disk instead of reading it into memory.
 *
 * @param onProgress called with the fraction sent so far, from 0 to 1
 */
export function uploadMeetingFile(
  meetingId: string,
  file: File,
  onProgress?: (fraction: number) => void,
): Promise<MeetingFile> {
  return new Promise((resolve, reject) => {
    const token = getToken()
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `/api/meetings/${meetingId}/files`)
    // No Content-Type: the browser sets multipart/form-data with its boundary.
    for (const [name, value] of Object.entries(authHeaders(token))) xhr.setRequestHeader(name, value)

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(e.loaded / e.total)
    }
    xhr.onload = () => {
      const body = parseJson(xhr.responseText)
      if (xhr.status >= 200 && xhr.status < 300) resolve(body as MeetingFile)
      else reject(toApiError(xhr.status, xhr.statusText, body, token !== null))
    }
    xhr.onerror = () =>
      reject(new ApiError(0, "The upload didn't reach the server. Check your connection and try again."))

    const form = new FormData()
    form.append('file', file)
    xhr.send(form)
  })
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** One file being uploaded, or waiting for its turn. Finished uploads leave the list; failed ones stay until dismissed. */
export interface FileUpload {
  id: number
  name: string
  /** Fraction sent so far, from 0 to 1. */
  progress: number
  state: 'queued' | 'uploading' | 'failed'
  error: string | null
}

/** Uploads running at once for one meeting; the rest wait in a queue. */
const PARALLEL_UPLOADS = 3

/**
 * Uploads files to a meeting, each in its own request with its own progress, a few at a time. When an upload
 * finishes, the meeting's file list is refreshed and the upload leaves `uploads` once the file is listed.
 *
 * The state lives in the component that calls this hook, so keep that component mounted for as long as progress
 * should stay visible (the meeting row rather than the dialog, so closing the dialog doesn't lose it).
 */
export function useFileUploads(meetingId: string) {
  const queryClient = useQueryClient()
  const [uploads, setUploads] = useState<FileUpload[]>([])
  const queue = useRef<{ id: number; file: File }[]>([])
  const running = useRef(0)
  const nextId = useRef(1)

  const update = (id: number, patch: Partial<FileUpload>) =>
    setUploads((current) => current.map((u) => (u.id === id ? { ...u, ...patch } : u)))
  const remove = (id: number) => setUploads((current) => current.filter((u) => u.id !== id))

  async function run(id: number, file: File) {
    update(id, { state: 'uploading' })
    try {
      await uploadMeetingFile(meetingId, file, (progress) => update(id, { progress }))
      update(id, { progress: 1 })
      // Not a useMutation, so the refresh can't sit in onSuccess: each queued file is its own request.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: meetingFileKeys.list(meetingId) }),
        // The meeting list shows each meeting's file count.
        queryClient.invalidateQueries({ queryKey: meetingKeys.all }),
      ])
      remove(id)
    } catch (e) {
      update(id, { state: 'failed', error: e instanceof Error ? e.message : 'The upload failed.' })
    }
  }

  function pump() {
    while (running.current < PARALLEL_UPLOADS && queue.current.length > 0) {
      const { id, file } = queue.current.shift()!
      running.current++
      void run(id, file).finally(() => {
        running.current--
        pump()
      })
    }
  }

  function upload(files: Iterable<File>) {
    const added: FileUpload[] = []
    for (const file of files) {
      const id = nextId.current++
      queue.current.push({ id, file })
      added.push({ id, name: file.name, progress: 0, state: 'queued', error: null })
    }
    setUploads((current) => [...current, ...added])
    pump()
  }

  return { uploads, upload, dismiss: remove }
}

/** A file's content, fetched with the bearer token. The browser holds the whole file in memory as a blob. */
export async function fetchMeetingFileContent(meetingId: string, fileId: string): Promise<Blob> {
  const res = await apiFetch(`/meetings/${meetingId}/files/${fileId}/content`)
  return res.blob()
}

/** Downloads a file and saves it under its original name (from the file list, not `Content-Disposition`). */
export function useDownloadMeetingFile(meetingId: string) {
  return useMutation({
    mutationFn: async (file: Pick<MeetingFile, 'id' | 'name'>) =>
      saveFile(await fetchMeetingFileContent(meetingId, file.id), file.name),
  })
}

/** Deletes a file, then refreshes the meeting's file list and the meetings list (which shows the file count). */
export function useDeleteMeetingFile(meetingId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (file: Pick<MeetingFile, 'id' | 'name'>) =>
      api<void>(`/meetings/${meetingId}/files/${file.id}`, { method: 'DELETE' }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: meetingFileKeys.list(meetingId) }),
        queryClient.invalidateQueries({ queryKey: meetingKeys.all }),
      ]),
  })
}
