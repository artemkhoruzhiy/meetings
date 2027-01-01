// The limits of a password a user chooses. They mirror NewPassword on the backend, so change both together. The
// backend also allows at most 72 bytes, which only a long password with non-Latin letters exceeds; it reports that one.
export const MIN_PASSWORD = 8
export const MAX_PASSWORD = 72

/** What to tell the user about a password of the wrong length, or null if its length is fine. */
export function passwordLengthError(password: string): string | null {
  if (password.length < MIN_PASSWORD) return `Password must be at least ${MIN_PASSWORD} characters`
  if (password.length > MAX_PASSWORD) return `Password must be at most ${MAX_PASSWORD} characters`
  return null
}
