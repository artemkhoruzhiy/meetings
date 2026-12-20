import { LOCALE } from '@/app/locale'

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

const uploadedAtFormat = new Intl.DateTimeFormat(LOCALE, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

/** An upload time in local time: "20 Dec 2026, 14:05". */
export function formatUploadedAt(iso: string): string {
  return uploadedAtFormat.format(new Date(iso))
}
