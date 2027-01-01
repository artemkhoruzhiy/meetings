import type { Meeting } from '@/api/meetings'
import type { TimeSettings } from '@/lib/timeSettings'
import { dayHeading, daysFromToday, formatTimeRange, groupByDay } from './formatMeetingTime'

const NOW = new Date(2026, 10, 21, 18, 0) // Saturday 21 Nov 2026
const iso = (day: number, h: number, m = 0, month = 11, year = 2026) =>
  new Date(year, month - 1, day, h, m).toISOString()
const meeting = (id: string, startsAt: string, endsAt: string): Meeting => ({
  id,
  title: id,
  description: null,
  startsAt,
  endsAt,
  createdAt: startsAt,
  fileCount: 0,
})

test('daysFromToday counts calendar days, not 24-hour periods', () => {
  expect(daysFromToday(new Date(2026, 10, 21, 23, 59), NOW)).toBe(0)
  expect(daysFromToday(new Date(2026, 10, 22, 0, 1), NOW)).toBe(1)
})

test('groups meetings by the day they start on', () => {
  const groups = groupByDay([
    meeting('a', iso(21, 19), iso(21, 20)),
    meeting('b', iso(21, 23), iso(22, 1)),
    meeting('c', iso(22, 9), iso(22, 10)),
    meeting('d', iso(25, 9), iso(25, 10)),
  ])

  expect(groups.map((g) => [g.day.getDate(), g.meetings.map((m) => m.id)])).toEqual([
    [21, ['a', 'b']],
    [22, ['c']],
    [25, ['d']],
  ])
})

test('day headings say Today, Tomorrow or the weekday, with the date', () => {
  expect(dayHeading(new Date(2026, 10, 21), NOW)).toEqual({ title: 'Today', date: '21 November' })
  expect(dayHeading(new Date(2026, 10, 22), NOW)).toEqual({ title: 'Tomorrow', date: '22 November' })
  expect(dayHeading(new Date(2026, 10, 25), NOW)).toEqual({ title: 'Wednesday', date: '25 November' })
  expect(dayHeading(new Date(2027, 0, 4), NOW)).toEqual({ title: 'Monday', date: '4 January 2027' })
})

test('a same-day meeting shows only times, in 24-hour format', () => {
  expect(formatTimeRange(iso(21, 19, 30), iso(21, 20, 45))).toBe('19:30–20:45')
})

test('a meeting ending exactly at midnight reads as one day', () => {
  expect(formatTimeRange(iso(21, 23), iso(22, 0))).toBe('23:00–00:00')
})

test('a meeting still running from yesterday gets a Yesterday heading', () => {
  expect(dayHeading(new Date(2026, 10, 20), NOW)).toEqual({ title: 'Yesterday', date: '20 November' })
})

test('a meeting past midnight also shows the end date', () => {
  expect(formatTimeRange(iso(21, 23), iso(22, 1))).toBe('23:00 – 22 Nov, 01:00')
})

describe('in a chosen zone', () => {
  const tokyo: TimeSettings = { timeZone: 'Asia/Tokyo', timeFormat: 'TWENTY_FOUR_HOUR' }
  const newYork: TimeSettings = { timeZone: 'America/New_York', timeFormat: 'TWELVE_HOUR' }
  // 21 November, 18:00 in London; already 03:00 on the 22nd in Tokyo and still 13:00 on the 21st in New York.
  const now = new Date('2026-11-21T18:00:00Z')

  test('12:00 UTC is 21:00 in Tokyo, or 9:00 pm on a 12-hour clock', () => {
    const noon = ['2026-11-21T12:00:00Z', '2026-11-21T13:30:00Z'] as const
    expect(formatTimeRange(...noon, tokyo)).toBe('21:00–22:30')
    expect(formatTimeRange(...noon, { ...tokyo, timeFormat: 'TWELVE_HOUR' })).toBe('9:00 pm–10:30 pm')
  })

  test('a 12-hour clock calls noon 12:00 pm and midnight 12:00 am', () => {
    expect(formatTimeRange('2026-11-21T17:00:00Z', '2026-11-22T05:00:00Z', newYork)).toBe('12:00 pm–12:00 am')
  })

  test('a meeting runs past midnight by the date of the zone', () => {
    const meeting = ['2026-11-21T14:00:00Z', '2026-11-21T16:00:00Z'] as const
    expect(formatTimeRange(...meeting, tokyo)).toBe('23:00 – 22 Nov, 01:00')
    expect(formatTimeRange(...meeting, newYork)).toBe('9:00 am–11:00 am')
  })

  test('the same instant is another day, and another year, in another zone', () => {
    const newYear = new Date('2026-12-31T20:00:00Z')
    expect(dayHeading(newYear, now, tokyo)).toEqual({ title: 'Friday', date: '1 January 2027' })
    expect(dayHeading(newYear, now, newYork)).toEqual({ title: 'Thursday', date: '31 December' })
  })

  test('Today and Tomorrow follow the zone', () => {
    const evening = new Date('2026-11-22T02:00:00Z')
    expect(dayHeading(evening, now, tokyo)).toEqual({ title: 'Today', date: '22 November' })
    expect(dayHeading(evening, now, newYork)).toEqual({ title: 'Today', date: '21 November' })
    const nextMorning = new Date('2026-11-22T16:00:00Z')
    expect(dayHeading(nextMorning, now, tokyo)).toEqual({ title: 'Tomorrow', date: '23 November' })
    expect(dayHeading(nextMorning, now, newYork)).toEqual({ title: 'Tomorrow', date: '22 November' })
  })

  test('groups meetings by the day of the zone', () => {
    // Midnight in Tokyo lies between the first two, and midnight in New York between the last two.
    const meetings = ['2026-11-21T14:00:00Z', '2026-11-21T15:00:00Z', '2026-11-22T05:00:00Z'].map((startsAt, i) =>
      meeting(String(i), startsAt, startsAt),
    )
    const groups = (settings: TimeSettings) => groupByDay(meetings, settings).map((g) => g.meetings.map((m) => m.id))
    expect(groups(tokyo)).toEqual([['0'], ['1', '2']])
    expect(groups(newYork)).toEqual([['0', '1'], ['2']])
  })

  test.each([
    ['forward', '2030-03-10', '2030-03-11'],
    ['back', '2030-11-03', '2030-11-04'],
  ])('counts a day on which the clocks go %s as one day', (_, changeDay, nextDay) => {
    const noon = (day: string) => new Date(`${day}T17:00:00Z`)
    expect(daysFromToday(noon(nextDay), noon(changeDay), newYork)).toBe(1)
    expect(daysFromToday(noon(changeDay), noon(nextDay), newYork)).toBe(-1)
  })
})
