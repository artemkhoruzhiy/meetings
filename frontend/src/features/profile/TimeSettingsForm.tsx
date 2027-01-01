import { useMemo, useState, type FormEvent } from 'react'
import {
  Autocomplete,
  Button,
  Card,
  Description,
  EmptyState,
  FieldError,
  Form,
  Label,
  ListBox,
  Radio,
  RadioGroup,
  SearchField,
  Select,
  Spinner,
  useFilter,
} from '@heroui/react'
import type { TimeFormat, User } from '@/api/auth'
import { useUpdatePreferences, type UpdatePreferencesRequest } from '@/api/profile'
import { toFormErrors } from '@/lib/formErrors'
import { defaultTimeSettings } from '@/lib/timeSettings'
import { timeZoneIds, timeZoneName } from './timeZones'

/** Stands for a null `timeZone`, because an option needs a key. */
const AUTOMATIC = 'automatic'

const TIME_FORMATS: { value: TimeFormat; label: string }[] = [
  { value: 'TWENTY_FOUR_HOUR', label: '24-hour (21:00)' },
  { value: 'TWELVE_HOUR', label: '12-hour (9:00 pm)' },
]

export function TimeSettingsForm({ user }: { user: User }) {
  const update = useUpdatePreferences()
  // Only what the user has changed here, so the rest follows the account if it changes elsewhere.
  const [changes, setChanges] = useState<Partial<UpdatePreferencesRequest>>({})
  const { timeZone, timeFormat } = { timeZone: user.timeZone, timeFormat: user.timeFormat, ...changes }
  const errors = toFormErrors(update.error)
  const { contains } = useFilter({ sensitivity: 'base' })
  const zones = useMemo(
    () => [
      { id: AUTOMATIC, name: `Automatic (${timeZoneName(defaultTimeSettings().timeZone)})` },
      ...timeZoneIds(user.timeZone).map((id) => ({ id, name: timeZoneName(id) })),
    ],
    [user.timeZone],
  )

  function change(next: Partial<UpdatePreferencesRequest>) {
    setChanges({ ...changes, ...next })
    update.reset()
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    update.mutate({ timeZone, timeFormat })
  }

  return (
    <Card>
      <Card.Header className="gap-1">
        <h2 id="time-settings-heading" className="text-lg font-semibold">
          Date and time
        </h2>
        <Card.Description>How you see and enter times, on every device you log in on.</Card.Description>
      </Card.Header>
      <Card.Content>
        <Form
          aria-labelledby="time-settings-heading"
          className="flex flex-col gap-4"
          validationErrors={errors.fields}
          onSubmit={onSubmit}
        >
          {/* A Select with a search field in it, not HeroUI's Autocomplete: the button of that one has no size, so a screen
              reader on a touch screen may not find it. */}
          <Select
            fullWidth
            name="timeZone"
            // Both fields are locked during a save: a change resets the mutation, which would drop its result.
            isDisabled={update.isPending}
            value={timeZone ?? AUTOMATIC}
            onChange={(key) => change({ timeZone: key === AUTOMATIC ? null : String(key) })}
          >
            <Label>Time zone</Label>
            <Select.Trigger className="min-h-11 sm:min-h-10">
              <Select.Value className="text-base sm:text-sm" />
              <Select.Indicator />
            </Select.Trigger>
            <Description>Automatic follows the device you are using.</Description>
            <FieldError />
            <Select.Popover className="flex flex-col overflow-hidden">
              <Autocomplete.Filter filter={contains}>
                <SearchField autoFocus aria-label="Search time zones" variant="secondary" className="shrink-0 p-2 pb-1">
                  <SearchField.Group className="h-11 sm:h-10">
                    <SearchField.SearchIcon />
                    <SearchField.Input placeholder="City or region" />
                    <SearchField.ClearButton />
                  </SearchField.Group>
                </SearchField>
                {/* `items`, so the 420 options are built once and not on every render of the form. */}
                <ListBox
                  items={zones}
                  className="max-h-80 min-h-0 overflow-y-auto"
                  renderEmptyState={() => <EmptyState>No time zones found</EmptyState>}
                >
                  {({ name }) => (
                    <ListBox.Item textValue={name} className="min-h-11 sm:min-h-9">
                      {name}
                      <ListBox.ItemIndicator />
                    </ListBox.Item>
                  )}
                </ListBox>
              </Autocomplete.Filter>
            </Select.Popover>
          </Select>

          <RadioGroup
            name="timeFormat"
            isReadOnly={update.isPending}
            value={timeFormat}
            onChange={(value) => change({ timeFormat: value as TimeFormat })}
          >
            <Label>Time format</Label>
            {TIME_FORMATS.map(({ value, label }) => (
              <Radio key={value} value={value} className="mt-0">
                <Radio.Content className="min-h-11 sm:min-h-9">
                  <Radio.Control>
                    <Radio.Indicator />
                  </Radio.Control>
                  {label}
                </Radio.Content>
              </Radio>
            ))}
            <FieldError />
          </RadioGroup>

          {errors.form && (
            <p role="alert" className="text-sm text-danger">
              {errors.form}
            </p>
          )}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Button type="submit" className="min-h-11 w-full sm:w-auto" isPending={update.isPending}>
              {({ isPending }) => (
                <>
                  {isPending && <Spinner color="current" size="sm" />}
                  {isPending ? 'Saving…' : 'Save time settings'}
                </>
              )}
            </Button>
            {/* Always mounted, so screen readers announce the message when it appears. */}
            <p role="status" className="text-sm text-muted">
              {update.isSuccess && 'Time settings saved.'}
            </p>
          </div>
        </Form>
      </Card.Content>
    </Card>
  )
}
