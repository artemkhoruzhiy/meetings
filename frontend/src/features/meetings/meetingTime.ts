import {
  fromAbsolute,
  toCalendarDate,
  toCalendarDateTime,
  type CalendarDate,
  type ZonedDateTime,
} from '@internationalized/date'
import { defaultTimeSettings, type TimeSettings } from '@/lib/timeSettings'

// Dates and times here are wall-clock ones in the zone of the settings passed in. Pass the ones from
// `useTimeSettings()`: the default is the zone of the device, whatever the account says.

/** Meetings start and end on a 15-minute grid. Times are minutes since midnight. */
export const SLOT_MINUTES = 15
export const DEFAULT_DURATION = 60
const DAY_MINUTES = 24 * 60
const MAX_DURATION = 8 * 60
const MINUTE_MS = 60_000

export interface Slot {
  date: CalendarDate
  minutes: number
}

/** When the first 15-minute slot at or after `now` starts. Every zone is a multiple of 15 minutes away from UTC. */
function nextSlotStart(now: Date): number {
  const slot = SLOT_MINUTES * MINUTE_MS
  return Math.ceil(now.getTime() / slot) * slot
}

const minutesOfDay = (time: ZonedDateTime) => time.hour * 60 + time.minute

/** The first 15-minute slot at or after `now`, rolling over to tomorrow just before midnight. */
export function nextSlot(now: Date, { timeZone }: TimeSettings = defaultTimeSettings()): Slot {
  const slot = fromAbsolute(nextSlotStart(now), timeZone)
  return { date: toCalendarDate(slot), minutes: minutesOfDay(slot) }
}

/**
 * Start times offered for `date`: none for a past day, from the next slot on today, the whole day later. When the
 * clocks go forward, the times they skip are left out. When they go back, the repeated times mean the first round.
 */
export function startOptions(date: CalendarDate, now: Date, settings: TimeSettings = defaultTimeSettings()): number[] {
  const earliest = nextSlotStart(now)
  const options: number[] = []
  for (let m = 0; m < DAY_MINUTES; m += SLOT_MINUTES) {
    const start = toDate(date, m, settings).getTime()
    if (start >= earliest && minutesOfDay(fromAbsolute(start, settings.timeZone)) === m) options.push(m)
  }
  return options
}

/** Meeting lengths offered for the end time: 15 minutes to 8 hours. */
export const DURATION_OPTIONS: readonly number[] = Array.from(
  { length: MAX_DURATION / SLOT_MINUTES },
  (_, i) => (i + 1) * SLOT_MINUTES,
)

/** The instant of a wall-clock time on `date`. Minutes past midnight roll into the next day. */
export function toDate(date: CalendarDate, minutes: number, { timeZone }: TimeSettings = defaultTimeSettings()): Date {
  return toCalendarDateTime(date).add({ minutes }).toDate(timeZone)
}

/** When a meeting of this length ends. Counts real time, so it also holds while the clocks change. */
export function endOf(start: Date, duration: number): Date {
  return new Date(start.getTime() + duration * MINUTE_MS)
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}
