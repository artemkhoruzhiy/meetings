import { formatFileSize, formatUploadedAt } from './formatFile'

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
