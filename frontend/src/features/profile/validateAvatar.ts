/** Mirrors the backend's avatar size limit (1024 steps). */
const MAX_MB = 5
export const MAX_AVATAR_SIZE = MAX_MB * 1024 * 1024

/** The types the backend accepts as an avatar. The file picker offers the files that the browser gives these types. */
export const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const TYPE_NAMES = 'JPEG, PNG or WebP'

/** The requirements, to show next to the upload button. */
export const AVATAR_TYPES_AND_LIMIT = `${TYPE_NAMES}, up to ${MAX_MB}\u00a0MB.`

/** For a file of another type, and for one whose content turns out not to be a picture. */
export const NOT_A_PICTURE = `This file can't be used. Choose a ${TYPE_NAMES} picture.`

/**
 * Why a file can't become an avatar, or null if it can. The browser takes the type from the file's extension, so
 * whether it really is a picture shows only on decoding it. A picture of another format under one of these extensions
 * passes if the browser can decode it, which is harmless: what gets uploaded is a new PNG.
 */
export function rejectionReason(file: Pick<File, 'type' | 'size'>): string | null {
  if (!AVATAR_TYPES.includes(file.type)) return NOT_A_PICTURE
  if (file.size > MAX_AVATAR_SIZE) return `This picture is over the ${MAX_MB} MB limit. Choose a smaller one.`
  return null
}
