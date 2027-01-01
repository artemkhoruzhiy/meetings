import { MAX_AVATAR_SIZE, rejectionReason } from './validateAvatar'

test.each(['image/jpeg', 'image/png', 'image/webp'])('accepts %s up to the size limit', (type) => {
  expect(rejectionReason({ type, size: MAX_AVATAR_SIZE })).toBeNull()
})

test('names the accepted types for a file of another type', () => {
  expect(rejectionReason({ type: 'image/gif', size: 1 })).toMatch(/JPEG, PNG or WebP/)
  expect(rejectionReason({ type: '', size: 1 })).toMatch(/JPEG, PNG or WebP/)
})

test('names the limit for a file over it', () => {
  expect(rejectionReason({ type: 'image/png', size: MAX_AVATAR_SIZE + 1 })).toMatch(/5 MB/)
})
