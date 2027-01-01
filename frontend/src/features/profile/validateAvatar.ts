/** Mirrors the backend's avatar size limit (5 MB, 1024 steps). */
export const MAX_AVATAR_SIZE = 5 * 1024 * 1024

/** The types the backend accepts as an avatar. The file picker offers the files that the browser gives these types. */
export const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp']

/** For a file of another type, and for one whose content turns out not to be a picture. */
export const NOT_A_PICTURE = "This file can't be used. Choose a JPEG, PNG or WebP picture."

/** Why a file can't become an avatar, or null if it can. Whether it really is a picture shows only on decoding it. */
export function rejectionReason(file: Pick<File, 'type' | 'size'>): string | null {
  if (!AVATAR_TYPES.includes(file.type)) return NOT_A_PICTURE
  if (file.size > MAX_AVATAR_SIZE) return 'This picture is over the 5 MB limit. Choose a smaller one.'
  return null
}
