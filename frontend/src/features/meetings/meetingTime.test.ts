import { CalendarDate } from '@internationalized/date'
import type { TimeSettings } from '@/lib/timeSettings'
import { endOf, nextSlot, startOptions, toDate } from './meetingTime'

const inZone = (timeZone: string): TimeSettings => ({ timeZone, timeFormat: 'TWENTY_FOUR_HOUR' })
const tokyo = inZone('Asia/Tokyo')
const newYork = inZone('America/New_York')
const at = (h: number, m = 0) => h * 60 + m

test('10:00 in Tokyo is 01:00 UTC', () => {
  expect(toDate(new CalendarDate(2030, 1, 16), at(10), tokyo).toISOString()).toBe('2030-01-16T01:00:00.000Z')
})

test('the next slot and its date follow the zone', () => {
  const now = new Date('2030-01-15T16:05:00Z')
  const slot = (settings: TimeSettings) => {
    const { date, minutes } = nextSlot(now, settings)
    return [date.toString(), minutes]
  }
  expect(slot(tokyo)).toEqual(['2030-01-16', at(1, 15)])
  expect(slot(newYork)).toEqual(['2030-01-15', at(11, 15)])
  // 45 minutes off the full hour.
  expect(slot(inZone('Asia/Kathmandu'))).toEqual(['2030-01-15', at(22)])
})

test('a day is past, today or later by the date of the zone', () => {
  const now = new Date('2030-01-15T16:05:00Z')
  const fifteenth = new CalendarDate(2030, 1, 15)
  expect(startOptions(fifteenth, now, tokyo)).toEqual([])
  expect(startOptions(fifteenth, now, newYork)[0]).toBe(at(11, 15))

  const sixteenth = new CalendarDate(2030, 1, 16)
  expect(startOptions(sixteenth, now, tokyo)[0]).toBe(at(1, 15))
  expect(startOptions(sixteenth, now, newYork)).toHaveLength(96)
})

describe('when the clocks go forward', () => {
  // In New York, 02:00 becomes 03:00.
  const day = new CalendarDate(2030, 3, 10)

  test('the skipped times are not offered', () => {
    const options = startOptions(day, new Date('2030-03-01T12:00:00Z'), newYork)
    expect(options).toHaveLength(92)
    expect(options.slice(6, 10)).toEqual([at(1, 30), at(1, 45), at(3), at(3, 15)])
  })

  test('the next slot is after the skipped hour', () => {
    expect(nextSlot(new Date('2030-03-10T06:50:00Z'), newYork).minutes).toBe(at(3))
  })

  test('a meeting keeps its length, and times after the change use the new offset', () => {
    const start = toDate(day, at(1, 30), newYork)
    expect(start.toISOString()).toBe('2030-03-10T06:30:00.000Z')
    expect(endOf(start, 120).toISOString()).toBe('2030-03-10T08:30:00.000Z')
    expect(toDate(day, at(10), newYork).toISOString()).toBe('2030-03-10T14:00:00.000Z')
  })
})

describe('when the clocks go back', () => {
  // In New York, 02:00 becomes 01:00, so 01:00–01:45 come twice.
  const day = new CalendarDate(2030, 11, 3)

  test('a repeated time is offered once and means the first round', () => {
    const options = startOptions(day, new Date('2030-11-01T12:00:00Z'), newYork)
    expect(options).toHaveLength(96)
    expect(toDate(day, at(1, 30), newYork).toISOString()).toBe('2030-11-03T05:30:00.000Z')
  })

  test('in the second round, no time that has passed is offered', () => {
    // 01:10 for the second time. 01:15 would mean the first round, 55 minutes ago.
    const now = new Date('2030-11-03T06:10:00Z')
    expect(startOptions(day, now, newYork)[0]).toBe(at(2))
  })
})
