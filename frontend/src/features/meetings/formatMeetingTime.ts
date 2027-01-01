import { fromAbsolute, toCalendarDate, type CalendarDate } from '@internationalized/date'
import type { Meeting } from '@/api/meetings'
import { defaultTimeSettings, formatDate, formatTime, type TimeSettings } from '@/lib/timeSettings'

// Days and times here follow the settings passed in. Pass the ones from `useTimeSettings()`: the default is the zone
// of the device with a 24-hour clock, whatever the account says.

const calendarDay = (instant: Date, { timeZone }: TimeSettings): CalendarDate =>
  toCalendarDate(fromAbsolute(instant.getTime(), timeZone))

const startOfDay = (instant: Date, settings: TimeSettings): Date =>
  calendarDay(instant, settings).toDate(settings.timeZone)

/** Whole calendar days from `now` to `date` in the chosen zone: 0 today, 1 tomorrow, -1 yesterday. */
export function daysFromToday(date: Date, now: Date, settings: TimeSettings = defaultTimeSettings()): number {
  // Rounded, because a day on which the clocks change is an hour shorter or longer.
  return Math.round((startOfDay(date, settings).getTime() - startOfDay(now, settings).getTime()) / 86_400_000)
}

const RELATIVE_DAYS = new Map([
  [-1, 'Yesterday'],
  [0, 'Today'],
  [1, 'Tomorrow'],
])

/** "Today", "Tomorrow" or "Yesterday" in the chosen zone; undefined for any other day. */
export function relativeDay(date: Date, now: Date, settings: TimeSettings): string | undefined {
  return RELATIVE_DAYS.get(daysFromToday(date, now, settings))
}

export interface DayGroup {
  /** The instant at which the day the meetings start on begins in the chosen zone. */
  day: Date
  meetings: Meeting[]
}

/**
 * The day a meeting ends on, for display. An end at exactly midnight belongs to the day before, so a meeting
 * from 23:00 to 00:00 reads as one day.
 */
export function lastDay(end: Date): Date {
  return new Date(end.getTime() - 1)
}

/** Groups meetings by the day they start on in the chosen zone, keeping their order. */
export function groupByDay(meetings: readonly Meeting[], settings: TimeSettings = defaultTimeSettings()): DayGroup[] {
  const groups: DayGroup[] = []
  for (const meeting of meetings) {
    const day = startOfDay(new Date(meeting.startsAt), settings)
    const last = groups.at(-1)
    if (last && last.day.getTime() === day.getTime()) last.meetings.push(meeting)
    else groups.push({ day, meetings: [meeting] })
  }
  return groups
}

/** A day heading: "Today" / "Tomorrow" / "Yesterday" (a meeting still running) / "Monday", with the date ("23 November", plus the year if not this one). */
export function dayHeading(
  day: Date,
  now: Date,
  settings: TimeSettings = defaultTimeSettings(),
): { title: string; date: string } {
  const title = relativeDay(day, now, settings) ?? formatDate(day, { weekday: 'long' }, settings)
  const thisYear = calendarDay(day, settings).year === calendarDay(now, settings).year
  const date = formatDate(day, { day: 'numeric', month: 'long', year: thisYear ? undefined : 'numeric' }, settings)
  return { title, date }
}

/**
 * A meeting's time under its day heading: just the times for a same-day meeting ("19:00–20:00"),
 * and the end date too when it runs past midnight ("23:00 – 22 Nov, 01:00").
 */
export function formatTimeRange(
  startsAt: string,
  endsAt: string,
  settings: TimeSettings = defaultTimeSettings(),
): string {
  const start = new Date(startsAt)
  const end = new Date(endsAt)
  const times = [formatTime(start, settings), formatTime(end, settings)]
  if (daysFromToday(lastDay(end), start, settings) === 0) return times.join('–')
  return `${times[0]} – ${formatDate(end, { day: 'numeric', month: 'short' }, settings)}, ${times[1]}`
}
