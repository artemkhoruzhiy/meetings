import { useMemo } from 'react'
import { DateFormatter, getLocalTimeZone } from '@internationalized/date'
import { useCurrentUser, type TimeFormat } from '@/api/auth'
import { useIsAuthenticated } from '@/api/token'
import { LOCALE } from '@/app/locale'

/** How dates and times are shown and entered. Here "Automatic" is already resolved, so `timeZone` is a real zone. */
export interface TimeSettings {
  /** IANA id, such as "Europe/Warsaw". */
  timeZone: string
  timeFormat: TimeFormat
}

/** The settings of an account that hasn't chosen any: the zone of the device and a 24-hour clock. */
export function defaultTimeSettings(): TimeSettings {
  const device = getLocalTimeZone()
  // A device whose zone can't be determined reports "Etc/Unknown", which formatters refuse.
  return { timeZone: isSupported(device) ? device : 'UTC', timeFormat: 'TWENTY_FOUR_HOUR' }
}

/**
 * The time settings of the signed-in user. They are undefined until `/auth/me` has loaded: show a placeholder then
 * instead of a time, which could be in the wrong zone. If it fails to load, `error` says why.
 *
 * Without a signed-in user there is nothing to wait for, so the defaults apply.
 */
export function useTimeSettings(): { settings: TimeSettings | undefined; error: Error | null } {
  const isAuthenticated = useIsAuthenticated()
  const { data: user, error } = useCurrentUser()
  const isKnown = user !== undefined || !isAuthenticated
  const timeZone = user?.timeZone
  const timeFormat = user?.timeFormat

  const settings = useMemo(() => {
    if (!isKnown) return undefined
    const defaults = defaultTimeSettings()
    return {
      // A browser with older time zone data may not know a zone that the backend accepts, and would throw on every time.
      timeZone: timeZone && isSupported(timeZone) ? timeZone : defaults.timeZone,
      timeFormat: timeFormat ?? defaults.timeFormat,
    }
  }, [isKnown, timeZone, timeFormat])

  // After a failed refetch the settings loaded before still apply.
  return { settings, error: settings ? null : error }
}

function isSupported(timeZone: string): boolean {
  try {
    new DateFormatter(LOCALE, { timeZone })
    return true
  } catch {
    return false
  }
}

/** Formats the date of an instant in the chosen zone, with the given parts: `{ day: 'numeric', month: 'short' }`. */
export function formatDate(instant: Date, parts: Intl.DateTimeFormatOptions, { timeZone }: TimeSettings): string {
  return new DateFormatter(LOCALE, { ...parts, timeZone }).format(instant)
}

const TIME_PARTS = {
  TWENTY_FOUR_HOUR: { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' },
  TWELVE_HOUR: { hour: 'numeric', minute: '2-digit', hourCycle: 'h12' },
} as const satisfies Record<TimeFormat, Intl.DateTimeFormatOptions>

/** The time of an instant in the chosen zone and format: "21:00" or "9:00 pm". */
export function formatTime(instant: Date, { timeZone, timeFormat }: TimeSettings): string {
  return new DateFormatter(LOCALE, { ...TIME_PARTS[timeFormat], timeZone }).format(instant)
}
