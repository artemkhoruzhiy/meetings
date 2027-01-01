/**
 * Zones that Chromium lists under a name their city no longer goes by. A search for "Kyiv" should find it. These are the
 * current names in the IANA database, and a zone is saved under them.
 */
const RENAMED: Record<string, string> = {
  'Africa/Asmera': 'Africa/Asmara',
  'America/Coral_Harbour': 'America/Atikokan',
  'America/Godthab': 'America/Nuuk',
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Katmandu': 'Asia/Kathmandu',
  'Asia/Rangoon': 'Asia/Yangon',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
  'Atlantic/Faeroe': 'Atlantic/Faroe',
  'Europe/Kiev': 'Europe/Kyiv',
  'Pacific/Enderbury': 'Pacific/Kanton',
  'Pacific/Ponape': 'Pacific/Pohnpei',
  'Pacific/Truk': 'Pacific/Chuuk',
}

/** The current name of a zone that the browser reports, such as the zone of the device. */
export const currentId = (id: string) => RENAMED[id] ?? id

/**
 * The ids of the time zones to choose from, in alphabetical order.
 *
 * @param stored the zone of the account. It is always among them, even if this browser lists it under another name.
 */
export function timeZoneIds(stored: string | null): string[] {
  const ids = new Set(Intl.supportedValuesOf('timeZone').map(currentId))
  // Chromium leaves it out.
  ids.add('UTC')
  if (stored) ids.add(stored)
  return [...ids].sort()
}

/** An id as people write and search for it: "America/New York". */
export const timeZoneName = (id: string) => id.replaceAll('_', ' ')
