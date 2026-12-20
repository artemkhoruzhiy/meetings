import type { Meeting } from '@/api/meetings'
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
