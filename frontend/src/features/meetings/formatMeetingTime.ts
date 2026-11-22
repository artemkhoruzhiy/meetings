import type { Meeting } from '@/api/meetings'
import { LOCALE } from '@/app/locale'

const timeFmt = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit' })
const shortDateFmt = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short' })
const weekdayFmt = new Intl.DateTimeFormat(LOCALE, { weekday: 'long' })
const longDateFmt = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'long' })
const longDateWithYearFmt = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' })

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

/** Whole calendar days from `now` to `date` in the viewer's time zone: 0 today, 1 tomorrow, -1 yesterday. */
export function daysFromToday(date: Date, now: Date): number {
  return Math.round((startOfDay(date).getTime() - startOfDay(now).getTime()) / 86_400_000)
}

export interface DayGroup {
  /** Local midnight of the day the meetings start on. */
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

/** Groups meetings by the local day they start on, keeping their order. */
export function groupByDay(meetings: readonly Meeting[]): DayGroup[] {
  const groups: DayGroup[] = []
  for (const meeting of meetings) {
    const day = startOfDay(new Date(meeting.startsAt))
    const last = groups.at(-1)
    if (last && last.day.getTime() === day.getTime()) last.meetings.push(meeting)
    else groups.push({ day, meetings: [meeting] })
  }
  return groups
}

/** A day heading: "Today" / "Tomorrow" / "Yesterday" (a meeting still running) / "Monday", with the date ("23 November", plus the year if not this one). */
export function dayHeading(day: Date, now: Date): { title: string; date: string } {
  const days = daysFromToday(day, now)
  const title = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days === -1 ? 'Yesterday' : weekdayFmt.format(day)
  const date = (day.getFullYear() === now.getFullYear() ? longDateFmt : longDateWithYearFmt).format(day)
  return { title, date }
}

/**
 * A meeting's time under its day heading: just the times for a same-day meeting ("19:00–20:00"),
 * and the end date too when it runs past midnight ("23:00 – 22 Nov, 01:00").
 */
export function formatTimeRange(startsAt: string, endsAt: string): string {
  const start = new Date(startsAt)
  const end = new Date(endsAt)
  if (daysFromToday(lastDay(end), start) === 0) return `${timeFmt.format(start)}–${timeFmt.format(end)}`
  return `${timeFmt.format(start)} – ${shortDateFmt.format(end)}, ${timeFmt.format(end)}`
}
