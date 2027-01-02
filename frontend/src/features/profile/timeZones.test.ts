import { timeZoneIds, timeZoneName } from './timeZones'

test('offers zones under the current names of their cities', () => {
  const ids = timeZoneIds(null)

  expect(ids).toEqual(expect.arrayContaining(['Europe/Kyiv', 'Asia/Kolkata', 'Asia/Ho_Chi_Minh', 'America/Nuuk']))
  for (const old of ['Europe/Kiev', 'Asia/Calcutta', 'Asia/Saigon', 'America/Godthab']) expect(ids).not.toContain(old)
})

test('offers zones that have moved into a region under that region', () => {
  const ids = timeZoneIds(null)

  expect(ids).toEqual(expect.arrayContaining(['America/Argentina/Buenos_Aires', 'America/Indiana/Indianapolis']))
  for (const old of ['America/Buenos_Aires', 'America/Indianapolis']) expect(ids).not.toContain(old)
})

test('offers every zone once, in alphabetical order, and UTC', () => {
  const ids = timeZoneIds('Asia/Tokyo')

  expect(ids).toContain('UTC')
  expect(ids).toEqual([...new Set(ids)].sort())
})

test('offers only zones that times can be formatted in', () => {
  for (const timeZone of timeZoneIds(null)) expect(() => new Intl.DateTimeFormat('en-GB', { timeZone })).not.toThrow()
})

test('offers the stored zone even if the browser lists it under another name', () => {
  expect(timeZoneIds('Asia/Calcutta')).toEqual(expect.arrayContaining(['Asia/Calcutta', 'Asia/Kolkata']))
})

test('names a zone without underscores', () => {
  expect(timeZoneName('America/Argentina/Buenos_Aires')).toBe('America/Argentina/Buenos Aires')
})
