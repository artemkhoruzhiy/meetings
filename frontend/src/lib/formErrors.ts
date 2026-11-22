import { ApiError } from '@/api/client'

export interface FormErrors {
  /** Messages to show under individual fields, keyed by field name. */
  fields: Record<string, string>
  /** A message that belongs to the whole form, such as bad credentials or a network failure. */
  form?: string
}

/**
 * Splits a failed request into field-level and form-level messages for HeroUI's `Form validationErrors`. A 409 is attributed to `conflictField`
 * (e.g. a login that is already taken), because the backend reports it as a plain problem without an `errors` map.
 */
export function toFormErrors(error: Error | null, conflictField?: string): FormErrors {
  if (!error) return { fields: {} }
  if (!(error instanceof ApiError)) {
    return { fields: {}, form: 'Could not reach the server. Check your connection and try again.' }
  }
  if (Object.keys(error.fieldErrors).length > 0) return { fields: error.fieldErrors }
  if (error.status === 409 && conflictField) return { fields: { [conflictField]: error.message } }
  return { fields: {}, form: error.message }
}
