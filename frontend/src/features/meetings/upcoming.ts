import type { Meeting } from '@/api/meetings'

/** Meetings that haven't ended yet (including ones in progress), soonest first. */
export function upcomingMeetings(meetings: readonly Meeting[], now: number): Meeting[] {
  return meetings
    .filter((m) => new Date(m.endsAt).getTime() > now)
    .toSorted((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime())
}
