import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  Button,
  Calendar,
  Card,
  DateField,
  DatePicker,
  FieldError,
  Form,
  Input,
  Label,
  ListBox,
  Select,
  Skeleton,
  Spinner,
  TextField,
} from '@heroui/react'
import { toCalendarDate, toZoned, type CalendarDate, type ZonedDateTime } from '@internationalized/date'
import { useCreateMeeting } from '@/api/meetings'
import { toFormErrors } from '@/lib/formErrors'
import { formatTime, useTimeSettings, type TimeSettings } from '@/lib/timeSettings'
import { useNow } from '@/lib/useNow'
import { daysFromToday } from './formatMeetingTime'
import {
  DEFAULT_DURATION,
  DURATION_OPTIONS,
  endOf,
  formatDuration,
  nextSlot,
  startOptions,
  toDate,
} from './meetingTime'

export function CreateMeetingForm() {
  const { settings, error } = useTimeSettings()
  // Without the settings, 10:00 could be saved as the wrong instant. MeetingsPage shows the error.
  if (error) return null

  return (
    <Card id="new-meeting" aria-labelledby="new-meeting-heading" className="h-fit scroll-mt-6 p-5">
      <Card.Header>
        <h2 id="new-meeting-heading" className="text-lg font-semibold">
          New meeting
        </h2>
      </Card.Header>
      {settings ? <MeetingForm settings={settings} /> : <FormSkeleton />}
    </Card>
  )
}

/** The form itself. Dates and times in it are wall-clock ones in the zone of `settings`. */
function MeetingForm({ settings }: { settings: TimeSettings }) {
  const createMeeting = useCreateMeeting()
  const errors = toFormErrors(createMeeting.error)
  const [title, setTitle] = useState('')
  const [date, setDate] = useState<CalendarDate | null>(() => nextSlot(new Date(), settings).date)
  // Times start empty. The end is kept as a duration: picking a start sets it to 1 hour,
  // and moving the start later moves the end with it.
  const [pickedStart, setStart] = useState<number | null>(null)
  const [duration, setDuration] = useState<number | null>(null)
  const titleRef = useRef<HTMLInputElement>(null)

  // The home page's "New meeting" button links to #new-meeting; start typing right away.
  // MeetingsPage scrolls the form into view once the list above it has loaded.
  useEffect(() => {
    if (window.location.hash === '#new-meeting') titleRef.current?.focus({ preventScroll: true })
  }, [])

  const nowMs = useNow()
  const now = new Date(nowMs)
  const today = nextSlot(now, settings).date
  // Memoised, because working out a day of slots in a zone other than the device's is too slow for every keystroke.
  const starts = useMemo(() => {
    if (!date) return []
    return startOptions(date, new Date(nowMs), settings).map((minutes) => ({
      minutes,
      label: formatTime(toDate(date, minutes, settings), settings),
    }))
  }, [date, nowMs, settings])
  // A picked slot can drop out of the list while the form is open (its time passes, or the date is now in the
  // past); treat it as not picked so the field, the end, the summary and the request always agree.
  const start = starts.some(({ minutes }) => minutes === pickedStart) ? pickedStart : null
  const startsAt = date && start != null ? toDate(date, start, settings) : null

  // The calendar highlights today in the zone of its value, or in the device's for a value without one. Memoised,
  // because the date field drops a half-typed date when it gets a new object.
  const { timeZone } = settings
  const zonedDate = useMemo(() => date && toZoned(date, timeZone), [date, timeZone])

  function onDateChange(value: ZonedDateTime | null) {
    const picked = value && toCalendarDate(value)
    setDate(picked)
    // Switching to today can leave an already picked start in the past; clear it rather than guess.
    if (pickedStart != null && picked && !startOptions(picked, now, settings).includes(pickedStart)) setStart(null)
  }

  function onStartChange(minutes: number) {
    setStart(minutes)
    if (duration == null) setDuration(DEFAULT_DURATION)
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!startsAt || duration == null) return
    createMeeting.mutate(
      {
        title: title.trim(),
        startsAt: startsAt.toISOString(),
        endsAt: endOf(startsAt, duration).toISOString(),
      },
      {
        onSuccess: () => {
          setTitle('')
          setStart(null)
          setDuration(null)
        },
      },
    )
  }

  return (
    <Form className="flex flex-col gap-4" validationErrors={errors.fields} onSubmit={onSubmit}>
      <TextField
        isRequired
        fullWidth
        name="title"
        value={title}
        onChange={setTitle}
        maxLength={200}
        validate={(v) => (v.trim() ? null : 'Enter a title')}
      >
        <Label>Title</Label>
        <Input ref={titleRef} className="min-h-11 text-base sm:min-h-10 sm:text-sm" placeholder="e.g. Weekly sync" />
        <FieldError />
      </TextField>

      <DatePicker
        isRequired
        name="date"
        granularity="day"
        value={zonedDate}
        onChange={onDateChange}
        minValue={today}
        validate={(v) => (v ? null : 'Pick a date')}
      >
        <Label>Date</Label>
        <DateField.Group fullWidth className="min-h-11 sm:min-h-10">
          <DateField.Input className="text-base sm:text-sm">
            {(segment) => <DateField.Segment segment={segment} />}
          </DateField.Input>
          <DateField.Suffix>
            <DatePicker.Trigger aria-label="Open calendar" className="min-h-11 min-w-11 sm:min-h-9 sm:min-w-9">
              <DatePicker.TriggerIndicator />
            </DatePicker.Trigger>
          </DateField.Suffix>
        </DateField.Group>
        <FieldError />
        <DatePicker.Popover>
          <Calendar aria-label="Meeting date" minValue={today}>
            <Calendar.Header>
              <Calendar.YearPickerTrigger>
                <Calendar.YearPickerTriggerHeading />
                <Calendar.YearPickerTriggerIndicator />
              </Calendar.YearPickerTrigger>
              <Calendar.NavButton slot="previous" />
              <Calendar.NavButton slot="next" />
            </Calendar.Header>
            <Calendar.Grid>
              <Calendar.GridHeader>{(day) => <Calendar.HeaderCell>{day}</Calendar.HeaderCell>}</Calendar.GridHeader>
              <Calendar.GridBody>{(d) => <Calendar.Cell date={d} />}</Calendar.GridBody>
            </Calendar.Grid>
            <Calendar.YearPickerGrid>
              <Calendar.YearPickerGridBody>
                {({ year }) => <Calendar.YearPickerCell year={year} />}
              </Calendar.YearPickerGridBody>
            </Calendar.YearPickerGrid>
          </Calendar>
        </DatePicker.Popover>
      </DatePicker>

      <div className="grid grid-cols-2 gap-3">
        <Select
          isRequired
          fullWidth
          name="startsAt"
          placeholder="Select time"
          isDisabled={!date || starts.length === 0}
          value={start == null ? null : String(start)}
          onChange={(key) => key != null && onStartChange(Number(key))}
        >
          <Label>Starts</Label>
          <Select.Trigger className="min-h-11 sm:min-h-10">
            <Select.Value className="text-base sm:text-sm" />
            <Select.Indicator />
          </Select.Trigger>
          <FieldError>
            {(v) => (v.validationDetails.valueMissing ? 'Pick a start time' : v.validationErrors.join(' '))}
          </FieldError>
          <Select.Popover className="max-h-72">
            <ListBox>
              {starts.map(({ minutes, label }) => (
                <ListBox.Item key={minutes} id={String(minutes)} textValue={label}>
                  {label}
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              ))}
            </ListBox>
          </Select.Popover>
        </Select>

        <Select
          isRequired
          fullWidth
          name="endsAt"
          placeholder="Select time"
          isDisabled={!startsAt}
          value={duration == null ? null : String(duration)}
          onChange={(key) => key != null && setDuration(Number(key))}
        >
          <Label>Ends</Label>
          <Select.Trigger className="min-h-11 sm:min-h-10">
            <Select.Value className="text-base sm:text-sm">
              {({ selectedText, isPlaceholder, defaultChildren }) => (isPlaceholder ? defaultChildren : selectedText)}
            </Select.Value>
            <Select.Indicator />
          </Select.Trigger>
          <FieldError />
          <Select.Popover className="max-h-72">
            <ListBox>
              {DURATION_OPTIONS.map((d) => {
                const endsAt = startsAt && endOf(startsAt, d)
                const end = endsAt ? formatTime(endsAt, settings) : ''
                const nextDay = endsAt && daysFromToday(endsAt, startsAt, settings) > 0 ? ' (next day)' : ''
                return (
                  <ListBox.Item key={d} id={String(d)} textValue={`${end}${nextDay}`}>
                    <div className="flex w-full items-baseline justify-between gap-3">
                      <span>
                        {end}
                        {nextDay}
                      </span>
                      <span className="text-xs text-muted">{formatDuration(d)}</span>
                    </div>
                    <ListBox.ItemIndicator />
                  </ListBox.Item>
                )
              })}
            </ListBox>
          </Select.Popover>
        </Select>
      </div>

      {start != null && duration != null && (
        <p className="text-sm text-muted" aria-live="polite">
          {formatDuration(duration)} meeting
        </p>
      )}

      {errors.form && (
        <p role="alert" className="text-sm text-danger">
          {errors.form}
        </p>
      )}
      <Button type="submit" fullWidth size="lg" isPending={createMeeting.isPending}>
        {({ isPending }) => (
          <>
            {isPending && <Spinner color="current" size="sm" />}
            {isPending ? 'Creating…' : 'Create meeting'}
          </>
        )}
      </Button>
    </Form>
  )
}

function FormSkeleton() {
  return (
    <div className="space-y-4" aria-label="Loading the form">
      <Skeleton className="h-16 w-full rounded-lg" />
      <Skeleton className="h-16 w-full rounded-lg" />
      <Skeleton className="h-16 w-full rounded-lg" />
      <Skeleton className="h-11 w-full rounded-lg" />
    </div>
  )
}
