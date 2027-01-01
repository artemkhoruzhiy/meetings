import { useState, type FormEvent } from 'react'
import {
  Alert,
  Button,
  Card,
  Description,
  FieldError,
  Form,
  Input,
  Label,
  Skeleton,
  Spinner,
  TextField,
} from '@heroui/react'
import { useCurrentUser, type User } from '@/api/auth'
import { useUpdateProfile } from '@/api/profile'
import { toFormErrors } from '@/lib/formErrors'
import { AvatarEditor } from './AvatarEditor'
import { PasswordForm } from './PasswordForm'
import { TimeSettingsForm } from './TimeSettingsForm'

export function ProfilePage() {
  const { data: user, error } = useCurrentUser()

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <title>Profile · Meetings</title>
      <h1 className="text-2xl font-semibold">Profile</h1>

      {user ? (
        <>
          <Card>
            <Card.Content className="flex flex-col gap-6">
              <AvatarEditor user={user} />
              <ProfileForm user={user} />
            </Card.Content>
          </Card>
          <TimeSettingsForm user={user} />
          <PasswordForm login={user.login} />
        </>
      ) : error ? (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Couldn't load your profile</Alert.Title>
            <Alert.Description>{error.message}</Alert.Description>
          </Alert.Content>
        </Alert>
      ) : (
        <Skeleton className="h-96 w-full rounded-3xl" />
      )}
    </div>
  )
}

function ProfileForm({ user }: { user: User }) {
  const update = useUpdateProfile()
  const [displayName, setDisplayName] = useState(user.displayName ?? '')
  const errors = toFormErrors(update.error)

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    // Show the name as the backend stored it: stripped, or empty once removed.
    update.mutate({ displayName }, { onSuccess: (saved) => setDisplayName(saved.displayName ?? '') })
  }

  return (
    <Form className="flex flex-col gap-4" validationErrors={errors.fields} onSubmit={onSubmit}>
      <TextField isReadOnly fullWidth name="login" value={user.login}>
        <Label>Login</Label>
        <Input className="min-h-11 bg-surface-secondary sm:min-h-10" />
        <Description>You log in with this. It can't be changed.</Description>
      </TextField>

      {/* No maxLength: the backend's message explains the limit, instead of the input silently cutting text off. */}
      <TextField
        fullWidth
        name="displayName"
        // Editing resets the mutation, which would drop a save in flight along with its result.
        isReadOnly={update.isPending}
        value={displayName}
        onChange={(value) => {
          setDisplayName(value)
          update.reset()
        }}
      >
        <Label>Display name</Label>
        <Input className="min-h-11 sm:min-h-10" autoComplete="name" />
        <Description>Shown instead of your login. Up to 50 characters. Leave empty to use your login.</Description>
        <FieldError />
      </TextField>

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
              {isPending ? 'Saving…' : 'Save'}
            </>
          )}
        </Button>
        {/* Always mounted, so screen readers announce the message when it appears. */}
        <p role="status" className="text-sm text-muted">
          {update.isSuccess && 'Display name saved.'}
        </p>
      </div>
    </Form>
  )
}
