import { CalendarDate } from '@internationalized/date'

/** Meetings start and end on a 15-minute grid. Times are minutes since local midnight. */
export const SLOT_MINUTES = 15
export const DEFAULT_DURATION = 60
const DAY_MINUTES = 24 * 60
const MAX_DURATION = 8 * 60

export interface Slot {
  date: CalendarDate
  minutes: number
}

/** The first 15-minute slot at or after `now`, rolling over to tomorrow just before midnight. */
export function nextSlot(now: Date): Slot {
  const minutes =
    Math.ceil((now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60) / SLOT_MINUTES) * SLOT_MINUTES
  const date = new CalendarDate(now.getFullYear(), now.getMonth() + 1, now.getDate())
  return minutes < DAY_MINUTES ? { date, minutes } : { date: date.add({ days: 1 }), minutes: 0 }
}

/** Start times offered for `date`: none for a past day, from the next slot on today, the whole day later. */
export function startOptions(date: CalendarDate, now: Date): number[] {
  const first = nextSlot(now)
  if (date.compare(first.date) < 0) return []
  const from = date.compare(first.date) === 0 ? first.minutes : 0
  const options: number[] = []
  for (let m = from; m < DAY_MINUTES; m += SLOT_MINUTES) options.push(m)
  return options
}

/** Meeting lengths offered for the end time: 15 minutes to 8 hours. */
export const DURATION_OPTIONS: readonly number[] = Array.from(
  { length: MAX_DURATION / SLOT_MINUTES },
  (_, i) => (i + 1) * SLOT_MINUTES,
)

/** A local wall-clock time on `date`, as a JS Date. Minutes past midnight roll into the next day. */
export function toDate(date: CalendarDate, minutes: number): Date {
  return new Date(date.year, date.month - 1, date.day, 0, minutes)
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}
