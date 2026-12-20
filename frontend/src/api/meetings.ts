import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './client'

// Mirrors MeetingDtos on the backend. Replace with generated types once OpenAPI codegen is set up.
export interface Meeting {
  id: string
  title: string
  description: string | null
  startsAt: string
  endsAt: string
  createdAt: string
  /** How many files are attached to the meeting. */
  fileCount: number
}

export interface CreateMeetingRequest {
  title: string
  description?: string
  startsAt: string
  endsAt: string
}

export const meetingKeys = {
  all: ['meetings'] as const,
}

export function useMeetings() {
  return useQuery({
    queryKey: meetingKeys.all,
    queryFn: () => api<Meeting[]>('/meetings'),
  })
}

export function useCreateMeeting() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateMeetingRequest) =>
      api<Meeting>('/meetings', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: meetingKeys.all }),
  })
}

/** Deletes a meeting together with its files, then refreshes the meetings list. */
export function useDeleteMeeting() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (meeting: Pick<Meeting, 'id' | 'title'>) => api<void>(`/meetings/${meeting.id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: meetingKeys.all }),
  })
}
