import { formatFileSize } from './formatFile'

/** Mirrors the backend's `max-file-size` (100MB, 1024 steps). */
export const MAX_FILE_SIZE = 100 * 1024 * 1024

/**
 * The extensions a meeting accepts, mirroring the backend's `SupportedFileType`. Only the extension is checked here:
 * browsers declare unreliable content types, and the backend still judges the declared type and, later, the content.
 */
const SUPPORTED = [
  { label: 'MP4', extensions: ['mp4'] },
  { label: 'WebM', extensions: ['webm'] },
  { label: 'MOV', extensions: ['mov'] },
  { label: 'MP3', extensions: ['mp3'] },
  { label: 'M4A', extensions: ['m4a'] },
  { label: 'WAV', extensions: ['wav'] },
  { label: 'PDF', extensions: ['pdf'] },
  { label: 'DOCX', extensions: ['docx'] },
  { label: 'PPTX', extensions: ['pptx'] },
  { label: 'XLSX', extensions: ['xlsx'] },
  { label: 'TXT', extensions: ['txt'] },
  { label: 'Markdown', extensions: ['md', 'markdown'] },
  { label: 'PNG', extensions: ['png'] },
  { label: 'JPEG', extensions: ['jpg', 'jpeg'] },
]

const EXTENSIONS = new Set(SUPPORTED.flatMap((t) => t.extensions))

/** For messages: "MP4, WebM, …, JPEG". */
export const SUPPORTED_TYPES = SUPPORTED.map((t) => t.label).join(', ')

/** Why a file can't be uploaded, or null if it can. */
export function rejectionReason(file: Pick<File, 'name' | 'size'>): string | null {
  const dot = file.name.lastIndexOf('.')
  const extension = dot < 0 ? '' : file.name.slice(dot + 1).toLowerCase()
  if (!EXTENSIONS.has(extension)) return `This type isn't supported. Supported types: ${SUPPORTED_TYPES}.`
  if (file.size > MAX_FILE_SIZE) {
    return `The file is ${formatFileSize(file.size)}, over the ${formatFileSize(MAX_FILE_SIZE)} limit.`
  }
  return null
}
