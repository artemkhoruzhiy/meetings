import { useEffect, useState } from 'react'
import { AlertDialog, Alert, Button, Card, Chip, Skeleton } from '@heroui/react'
import { useDeleteMeeting, useMeetings, type Meeting } from '@/api/meetings'
import { upcomingMeetings } from './upcoming'
import { useNow } from '@/lib/useNow'
import { CreateMeetingForm } from './CreateMeetingForm'
import { MeetingFilesButton } from './MeetingFilesButton'
import { dayHeading, formatTimeRange, groupByDay } from './formatMeetingTime'

export function MeetingsPage() {
  const { data: meetings, isPending, error } = useMeetings()
  const nowMs = useNow()
  const now = new Date(nowMs)
  const groups = meetings ? groupByDay(upcomingMeetings(meetings, nowMs)) : []

  // On narrow screens the form sits below the list, so wait for the list before scrolling to #new-meeting.
  useEffect(() => {
    if (!isPending && window.location.hash === '#new-meeting') {
      document.getElementById('new-meeting')?.scrollIntoView({ block: 'start' })
    }
  }, [isPending])

  return (
    <div className="grid gap-8 md:grid-cols-[1fr_320px]">
      <title>Schedule · Meetings</title>
      <section className="min-w-0 space-y-6">
        <h1 className="text-xl font-semibold">Upcoming meetings</h1>

        {isPending ? (
          <ScheduleSkeleton />
        ) : error ? (
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Couldn't load your meetings</Alert.Title>
              <Alert.Description>{error.message}</Alert.Description>
            </Alert.Content>
          </Alert>
        ) : groups.length === 0 ? (
          <p className="text-muted">No upcoming meetings. Use the form to schedule one.</p>
        ) : (
          groups.map(({ day, meetings: dayMeetings }) => {
            const heading = dayHeading(day, now)
            const id = `day-${day.getTime()}`
            return (
              <section key={id} aria-labelledby={id} className="space-y-2">
                <h2 id={id} className="flex items-baseline gap-2">
                  <span className="font-semibold">{heading.title}</span>{' '}
                  <span className="text-sm text-muted">{heading.date}</span>
                </h2>
                <ul className="space-y-2">
                  {dayMeetings.map((m) => (
                    <li key={m.id}>
                      <MeetingRow meeting={m} now={nowMs} />
                    </li>
                  ))}
                </ul>
              </section>
            )
          })
        )}
      </section>
      <CreateMeetingForm />
    </div>
  )
}

function MeetingRow({ meeting, now }: { meeting: Meeting; now: number }) {
  const inProgress = new Date(meeting.startsAt).getTime() <= now
  const remove = useDeleteMeeting()
  return (
    <Card className="gap-2 px-4 py-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2">
            <Card.Title className="min-w-0 break-words">{meeting.title}</Card.Title>
            {inProgress && (
              <Chip size="sm" variant="soft" color="success" className="shrink-0">
                Now
              </Chip>
            )}
          </div>
          <Card.Description className="tabular-nums">
            <time dateTime={meeting.startsAt}>{formatTimeRange(meeting.startsAt, meeting.endsAt)}</time>
            {meeting.fileCount > 0 && ` · ${meeting.fileCount} ${meeting.fileCount === 1 ? 'file' : 'files'}`}
            {remove.isPending && ' · Deleting…'}
          </Card.Description>
        </div>
        <MeetingFilesButton meeting={meeting} />
        <DeleteMeetingButton meeting={meeting} deleting={remove.isPending} onDelete={() => remove.mutate(meeting)} />
      </div>
      {remove.error && (
        <Alert status="danger" role="alert">
          <Alert.Indicator />
          <Alert.Content className="min-w-0">
            <Alert.Title className="wrap-anywhere">Couldn't delete {meeting.title}</Alert.Title>
            <Alert.Description>{remove.error.message}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}
    </Card>
  )
}

/** The "Delete" button on a meeting row. It asks first, and says how many files go with the meeting. */
function DeleteMeetingButton({
  meeting,
  deleting,
  onDelete,
}: {
  meeting: Meeting
  deleting: boolean
  onDelete: () => void
}) {
  const [confirming, setConfirming] = useState(false)
  const { fileCount } = meeting
  return (
    <>
      <Button
        variant="danger-soft"
        size="sm"
        aria-label={`Delete ${meeting.title}`}
        isDisabled={deleting}
        className="shrink-0 max-sm:min-h-11"
        onPress={() => setConfirming(true)}
      >
        Delete
      </Button>
      <AlertDialog>
        <AlertDialog.Backdrop isOpen={confirming} onOpenChange={setConfirming}>
          <AlertDialog.Container>
            <AlertDialog.Dialog className="sm:max-w-sm">
              <AlertDialog.Header>
                <AlertDialog.Icon status="danger" />
                <AlertDialog.Heading>Delete this meeting?</AlertDialog.Heading>
              </AlertDialog.Header>
              <AlertDialog.Body>
                <p className="wrap-anywhere">
                  {meeting.title} will be deleted for good
                  {fileCount > 0 && `, together with its ${fileCount === 1 ? 'file' : `${fileCount} files`}`}.
                </p>
              </AlertDialog.Body>
              <AlertDialog.Footer>
                <Button slot="close" variant="tertiary" className="max-sm:min-h-11">
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  className="max-sm:min-h-11"
                  onPress={() => {
                    setConfirming(false)
                    onDelete()
                  }}
                >
                  Delete meeting
                </Button>
              </AlertDialog.Footer>
            </AlertDialog.Dialog>
          </AlertDialog.Container>
        </AlertDialog.Backdrop>
      </AlertDialog>
    </>
  )
}

function ScheduleSkeleton() {
  return (
    <div className="space-y-2" aria-label="Loading meetings">
      <Skeleton className="h-5 w-40 rounded-lg" />
      {[0, 1, 2].map((i) => (
        <Card key={i} className="gap-2 px-4 py-3">
          <Skeleton className="h-4 w-2/5 rounded-lg" />
          <Skeleton className="h-3 w-24 rounded-lg" />
        </Card>
      ))}
    </div>
  )
}
