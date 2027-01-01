import { LOCALE } from '@/app/locale'
import { defaultTimeSettings, formatDate, formatTime, type TimeSettings } from '@/lib/timeSettings'

const UNITS = ['byte', 'kilobyte', 'megabyte', 'gigabyte'] as const

/**
 * A file size for people: "512 bytes", "1.5 kB", "90 MB". Steps are 1024, like the backend's "100MB" upload limit,
 * so a file the backend accepts never shows as more than 100 MB.
 */
export function formatFileSize(bytes: number): string {
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024
    unit++
  }
  return new Intl.NumberFormat(LOCALE, {
    style: 'unit',
    unit: UNITS[unit],
    unitDisplay: unit === 0 ? 'long' : 'short',
    maximumFractionDigits: value < 10 && unit > 0 ? 1 : 0,
  }).format(value)
}

/** An upload time in the chosen zone and format: "20 Dec 2026, 14:05". Pass the settings from `useTimeSettings()`. */
export function formatUploadedAt(iso: string, settings: TimeSettings = defaultTimeSettings()): string {
  const uploadedAt = new Date(iso)
  const date = formatDate(uploadedAt, { day: 'numeric', month: 'short', year: 'numeric' }, settings)
  return `${date}, ${formatTime(uploadedAt, settings)}`
}

/** A recording's length for people: "45 s", "4 min 5 s", "1 h 2 min". Rounded to the second. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  if (hours > 0) return minutes > 0 ? `${hours} h ${minutes} min` : `${hours} h`
  if (minutes > 0) return seconds > 0 ? `${minutes} min ${seconds} s` : `${minutes} min`
  return `${seconds} s`
}

/** "1 page" or "12 pages". */
export function formatPageCount(pages: number): string {
  return pages === 1 ? '1 page' : `${pages} pages`
}

const CONTENT_TYPE_LABELS: Record<string, string> = {
  'video/mp4': 'MP4',
  'audio/mp4': 'M4A',
  'video/webm': 'WebM',
  'audio/webm': 'WebM',
  'video/x-matroska': 'WebM',
  'video/quicktime': 'MOV',
  'audio/mpeg': 'MP3',
  'audio/vnd.wave': 'WAV',
  'audio/x-wav': 'WAV',
  'audio/wav': 'WAV',
  'application/pdf': 'PDF',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PowerPoint presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel spreadsheet',
  'text/plain': 'Text',
  'text/markdown': 'Markdown',
  'image/png': 'PNG',
  'image/jpeg': 'JPEG',
}

/** A detected content type for people: "application/pdf" becomes "PDF". Unknown types show as they are. */
export function formatContentType(contentType: string): string {
  return CONTENT_TYPE_LABELS[contentType] ?? contentType
}
