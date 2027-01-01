import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { authKeys, type TimeFormat, type TokenResponse, type User } from './auth'
import { api, apiFetch } from './client'
import { getToken, setToken } from './token'

// Mirrors ProfileDtos on the backend.
export interface UpdateProfileRequest {
  /** The backend strips surrounding whitespace; an empty value removes the name. */
  displayName: string
}

export interface ChangePasswordRequest {
  currentPassword: string
  newPassword: string
}

/** Replaces both settings. */
export interface UpdatePreferencesRequest {
  /** IANA id; null means "Automatic". */
  timeZone: string | null
  timeFormat: TimeFormat
}

export const profileKeys = {
  avatar: (avatarId: string | null) => ['profile', 'avatar', avatarId] as const,
}

export function useUpdateProfile() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: UpdateProfileRequest) => api<User>('/profile', { method: 'PUT', body: JSON.stringify(body) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.me }),
  })
}

/** Saves how the user sees and enters times. The whole app has the new settings as soon as it succeeds. */
export function useUpdatePreferences() {
  const queryClient = useQueryClient()
  return useMutation({
    // Without a connection, fail at once. By default the form would stay locked until there is one.
    networkMode: 'always',
    mutationFn: async (body: UpdatePreferencesRequest) => {
      const sentToken = getToken()
      const saved = await api<User>('/profile/preferences', { method: 'PUT', body: JSON.stringify(body) })
      // Doesn't wait for the refetch, which may fail. Not if the user has logged out meanwhile.
      if (getToken() === sentToken) queryClient.setQueryData(authKeys.me, saved)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: authKeys.me })
    },
  })
}

/**
 * Changes the password, which revokes every token of the user. Stores the one that comes back, so this browser stays
 * logged in. Invalidates nothing, because no cached data depends on the password.
 */
export function useChangePassword() {
  return useMutation({
    // Without a connection, fail at once. By default the password would change later, with nobody there to see it.
    networkMode: 'always',
    mutationFn: async (body: ChangePasswordRequest) => {
      const sentToken = getToken()
      const renewed = await api<TokenResponse>('/profile/password', { method: 'PUT', body: JSON.stringify(body) })
      // Not if the user has logged out meanwhile: the new token would log them back in, or replace the next user's.
      if (getToken() === sentToken) setToken(renewed.token, renewed.expiresAt)
    },
  })
}

/**
 * The signed-in user's avatar as a data URL, fetched with the token (an `<img>` can't send it). Undefined without an
 * avatar and until it has loaded. An avatar is small, and unlike a blob URL a data URL needs no revoking.
 *
 * @param avatarId `User.avatarId`. Every avatar has its own, so a loaded one never goes stale.
 */
export function useAvatar(avatarId: string | null): string | undefined {
  const { data } = useQuery<string | null>({
    queryKey: profileKeys.avatar(avatarId),
    queryFn: async () => toDataUrl(await (await apiFetch('/profile/avatar')).blob()),
    enabled: avatarId !== null,
    staleTime: Infinity,
    // Having no avatar counts as loaded, so that a removed one isn't the placeholder for the next.
    initialData: avatarId === null ? null : undefined,
    // Shows the replaced avatar until the new one has loaded, instead of flashing the initials.
    placeholderData: keepPreviousData,
  })
  return data ?? undefined
}

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

/** Takes the picture as a promise, so the mutation is already pending while the browser encodes it. */
export function useUploadAvatar() {
  const queryClient = useQueryClient()
  return useMutation({
    // Without a connection, fail at once. By default the mutation would wait for it, and the crop dialog with it.
    networkMode: 'always',
    mutationFn: async (picture: Promise<Blob>) => {
      const form = new FormData()
      form.append('file', await picture, 'avatar.png')
      // No Content-Type: the browser sets multipart/form-data with its boundary.
      await apiFetch('/profile/avatar', { method: 'PUT', body: form })
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.me }),
  })
}

export function useRemoveAvatar() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => api<void>('/profile/avatar', { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.me }),
  })
}
