import { Link } from 'react-router'
import { Alert, Card, Skeleton } from '@heroui/react'
import { buttonVariants } from '@heroui/styles'
import { useCurrentUser, userName } from '@/api/auth'
import { useMeetings, type Meeting } from '@/api/meetings'
import { daysFromToday, lastDay } from '@/features/meetings/formatMeetingTime'
import { upcomingMeetings } from '@/features/meetings/upcoming'
import { formatDate, formatTime, useTimeSettings, type TimeSettings } from '@/lib/timeSettings'
import { useNow } from '@/lib/useNow'

const PREVIEW_SIZE = 3

/** "Today", "Tomorrow" or a short date, in the chosen time zone. */
function dayLabel(date: Date, now: number, settings: TimeSettings): string {
  const days = daysFromToday(date, new Date(now), settings)
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  if (days === -1) return 'Yesterday'
  return formatDate(date, { weekday: 'short', day: 'numeric', month: 'short' }, settings)
}

export function HomePage() {
  const { data: user } = useCurrentUser()
  const { data: meetings, isPending, error: meetingsError } = useMeetings()
  const { settings, error: settingsError } = useTimeSettings()
  const error = meetingsError ?? settingsError
  const now = useNow()
  const upcoming = meetings ? upcomingMeetings(meetings, now) : []

  return (
    <div className="space-y-8">
      <title>Home · Meetings</title>

      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm text-muted">Welcome back</p>
          {user ? (
            <h1 className="text-2xl font-semibold break-words">{userName(user)}</h1>
          ) : (
            <Skeleton className="mt-1 h-8 w-56 max-w-full rounded-lg" />
          )}
        </div>
        <Link
          to="/meetings#new-meeting"
          className={buttonVariants({ variant: 'primary', size: 'lg', className: 'w-full sm:w-auto' })}
        >
          <PlusIcon />
          New meeting
        </Link>
      </section>

      {error ? (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Couldn't load your meetings</Alert.Title>
            <Alert.Description>{error.message}</Alert.Description>
          </Alert.Content>
        </Alert>
      ) : (
        <>
          <Card>
            <Card.Content className="flex flex-row items-center gap-4">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-foreground">
                <CalendarIcon />
              </span>
              <div aria-live="polite">
                <p className="text-sm text-muted">Upcoming meetings</p>
                {isPending ? (
                  <Skeleton className="mt-1 h-7 w-24 rounded-lg" />
                ) : upcoming.length > 0 ? (
                  <p className="text-2xl font-semibold tabular-nums">{upcoming.length}</p>
                ) : (
                  <p className="text-lg font-medium">None scheduled</p>
                )}
              </div>
            </Card.Content>
          </Card>

          <section aria-labelledby="next-up" className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <h2 id="next-up" className="text-lg font-semibold">
                Next up
              </h2>
              {upcoming.length > PREVIEW_SIZE && (
                <Link to="/meetings" className="link inline-flex min-h-11 items-center text-sm">
                  View all {upcoming.length}
                </Link>
              )}
            </div>

            {isPending || !settings ? (
              <MeetingListSkeleton />
            ) : upcoming.length === 0 ? (
              <Card className="items-center py-10 text-center">
                <span className="text-muted">
                  <CalendarIcon />
                </span>
                <Card.Title>Your schedule is clear</Card.Title>
                <Card.Description>Create a meeting and it will appear here.</Card.Description>
              </Card>
            ) : (
              <ul aria-labelledby="next-up" className="space-y-3">
                {upcoming.slice(0, PREVIEW_SIZE).map((m) => (
                  <li key={m.id}>
                    <MeetingCard meeting={m} now={now} settings={settings} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  )
}

function MeetingCard({ meeting, now, settings }: { meeting: Meeting; now: number; settings: TimeSettings }) {
  const starts = new Date(meeting.startsAt)
  const ends = new Date(meeting.endsAt)
  const inProgress = starts.getTime() <= now
  // A meeting that runs past midnight shows both days: "Today, 23:00 – Tomorrow, 01:00".
  const startDay = dayLabel(starts, now, settings)
  const endDay = dayLabel(lastDay(ends), now, settings)

  return (
    <Card className="flex-row items-center gap-4">
      <div
        aria-hidden="true"
        className="flex size-14 shrink-0 flex-col items-center justify-center rounded-xl bg-surface-secondary text-surface-secondary-foreground"
      >
        <span className="text-xs font-medium uppercase">{formatDate(starts, { month: 'short' }, settings)}</span>
        <span className="text-xl leading-none font-semibold tabular-nums">
          {formatDate(starts, { day: 'numeric' }, settings)}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <Card.Title className="truncate">{meeting.title}</Card.Title>
          {inProgress && (
            <span className="shrink-0 rounded-full bg-success-soft px-2 py-0.5 text-xs font-medium text-success-soft-foreground">
              Now
            </span>
          )}
        </div>
        <Card.Description>
          <time dateTime={meeting.startsAt}>{startDay}</time>
          {', '}
          {formatTime(starts, settings)} –{' '}
          <time dateTime={meeting.endsAt}>
            {endDay === startDay ? '' : `${endDay}, `}
            {formatTime(ends, settings)}
          </time>
        </Card.Description>
      </div>
    </Card>
  )
}

function MeetingListSkeleton() {
  return (
    <ul className="space-y-3" aria-label="Loading meetings">
      {Array.from({ length: PREVIEW_SIZE }, (_, i) => (
        <li key={i}>
          <Card className="flex-row items-center gap-4">
            <Skeleton className="size-14 shrink-0 rounded-xl" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-2/5 rounded-lg" />
              <Skeleton className="h-3 w-3/5 rounded-lg" />
            </div>
          </Card>
        </li>
      ))}
    </ul>
  )
}

function PlusIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="size-5">
      <path d="M10.75 4.75a.75.75 0 0 0-1.5 0v4.5h-4.5a.75.75 0 0 0 0 1.5h4.5v4.5a.75.75 0 0 0 1.5 0v-4.5h4.5a.75.75 0 0 0 0-1.5h-4.5v-4.5Z" />
    </svg>
  )
}

function CalendarIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="size-6">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5"
      />
    </svg>
  )
}
