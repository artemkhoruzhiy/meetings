import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, apiFetch, ApiError, authHeaders, failedRequest } from './client'
import { getToken } from './token'

// Mirrors MeetingFileDtos on the backend. Replace with generated types once OpenAPI codegen is set up.
export type MeetingFileStatus = 'PROCESSING' | 'READY' | 'FAILED'

export interface MeetingFile {
  id: string
  /** The original file name, as uploaded. */
  name: string
  /** In bytes. */
  size: number
  /** The type the browser declared on upload, or null if it sent none. */
  contentType: string | null
  uploadedAt: string
  status: MeetingFileStatus
}

export const meetingFileKeys = {
  list: (meetingId: string) => ['meetingFiles', meetingId] as const,
}

/** The meeting's files, newest first. */
export function useMeetingFiles(meetingId: string) {
  return useQuery({
    queryKey: meetingFileKeys.list(meetingId),
    queryFn: () => api<MeetingFile[]>(`/meetings/${meetingId}/files`),
  })
}

interface UploadOptions {
  /** Called with the fraction sent so far, from 0 to 1. */
  onProgress?: (fraction: number) => void
  signal?: AbortSignal
}

/**
 * Uploads one file. Uses XMLHttpRequest rather than `api()` because `fetch` has no upload progress events. The
 * `File` goes into the form as is, so the browser streams it from disk instead of reading it into memory.
 */
export function uploadMeetingFile(meetingId: string, file: File, options: UploadOptions = {}): Promise<MeetingFile> {
  const { onProgress, signal } = options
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
      else reject(failedRequest(xhr.status, xhr.statusText, body, token !== null))
    }
    xhr.onerror = () =>
      reject(new ApiError(0, "The upload didn't reach the server. Check your connection and try again."))
    xhr.onabort = () => reject(new DOMException('The upload was cancelled', 'AbortError'))
    signal?.addEventListener('abort', () => xhr.abort(), { once: true })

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
      await uploadMeetingFile(meetingId, file, { onProgress: (progress) => update(id, { progress }) })
      update(id, { progress: 1 })
      await queryClient.invalidateQueries({ queryKey: meetingFileKeys.list(meetingId) })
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

/**
 * Downloads a file with the bearer token and saves it under its original name. The content passes through a blob,
 * so the browser holds the whole file in memory while saving it.
 */
export async function downloadMeetingFile(meetingId: string, file: Pick<MeetingFile, 'id' | 'name'>) {
  const res = await apiFetch(`/meetings/${meetingId}/files/${file.id}/content`)
  const url = URL.createObjectURL(await res.blob())
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  document.body.append(link)
  link.click()
  link.remove()
  // Some browsers start reading the blob only after click() returns, so don't revoke it straight away.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function useDownloadMeetingFile(meetingId: string) {
  return useMutation({
    mutationFn: (file: Pick<MeetingFile, 'id' | 'name'>) => downloadMeetingFile(meetingId, file),
  })
}
