import { formatContentType, formatDuration, formatFileSize, formatPageCount, formatUploadedAt } from './formatFile'

test.each([
  [0, '0 bytes'],
  [512, '512 bytes'],
  [1536, '1.5 kB'],
  [90 * 1024 * 1024, '90 MB'],
  [100 * 1024 * 1024, '100 MB'],
  [5.25 * 1024 ** 3, '5.3 GB'],
])('formats %i bytes as %s', (bytes, expected) => {
  expect(formatFileSize(bytes)).toBe(expected)
})

test('formats the upload time in local time', () => {
  const local = new Date(2030, 0, 15, 9, 5)
  expect(formatUploadedAt(local.toISOString())).toBe('15 Jan 2030, 09:05')
})

test('formats the upload time in the chosen zone and format', () => {
  const iso = '2030-01-15T15:05:00Z'
  expect(formatUploadedAt(iso, { timeZone: 'Asia/Tokyo', timeFormat: 'TWENTY_FOUR_HOUR' })).toBe('16 Jan 2030, 00:05')
  expect(formatUploadedAt(iso, { timeZone: 'America/New_York', timeFormat: 'TWELVE_HOUR' })).toBe(
    '15 Jan 2030, 10:05 am',
  )
})

test.each([
  [0, '0 s'],
  [45_000, '45 s'],
  [45_600, '46 s'],
  [245_000, '4 min 5 s'],
  [300_000, '5 min'],
  [3_723_000, '1 h 2 min'],
  [7_200_000, '2 h'],
])('formats %i ms as %s', (ms, expected) => {
  expect(formatDuration(ms)).toBe(expected)
})

test('formats page counts', () => {
  expect(formatPageCount(1)).toBe('1 page')
  expect(formatPageCount(12)).toBe('12 pages')
})

test('names known content types and leaves unknown ones as they are', () => {
  expect(formatContentType('application/pdf')).toBe('PDF')
  expect(formatContentType('video/mp4')).toBe('MP4')
  expect(formatContentType('application/x-odd')).toBe('application/x-odd')
})
