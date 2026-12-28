import { useMutation, useQueryClient } from '@tanstack/react-query'
import { authKeys, type User } from './auth'
import { api } from './client'

// Mirrors ProfileDtos on the backend.
export interface UpdateProfileRequest {
  /** The backend strips surrounding whitespace; an empty value removes the name. */
  displayName: string
}

export function useUpdateProfile() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: UpdateProfileRequest) => api<User>('/profile', { method: 'PUT', body: JSON.stringify(body) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.me }),
  })
}
