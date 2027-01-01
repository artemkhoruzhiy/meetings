import { useState, type FormEvent } from 'react'
import { Button, Card, Form, Spinner } from '@heroui/react'
import { useChangePassword } from '@/api/profile'
import { toFormErrors } from '@/lib/formErrors'
import { MAX_PASSWORD, MIN_PASSWORD, passwordLengthError } from '@/lib/newPassword'
import { PasswordField } from '@/lib/PasswordField'

export function PasswordForm({ login }: { login: string }) {
  const change = useChangePassword()
  // Copies of two fields, to compare them while the user types. The form itself holds the values.
  const [newPassword, setNewPassword] = useState('')
  const [repeated, setRepeated] = useState('')
  const errors = toFormErrors(change.error)

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const data = new FormData(form)
    change.mutate(
      { currentPassword: String(data.get('currentPassword')), newPassword: String(data.get('newPassword')) },
      {
        // Clears the fields and their messages. React Aria keeps the messages on a form.reset() that isn't called from
        // a user event, so an old one would show up again under an empty field.
        onSuccess: () => form.dispatchEvent(new Event('reset')),
      },
    )
  }

  /** Takes the success message away once the user goes on, so it never stands next to a new error. */
  function clearSuccess() {
    if (change.isSuccess) change.reset()
  }

  return (
    <Card>
      <Card.Header className="gap-1">
        <h2 id="change-password-heading" className="text-lg font-semibold">
          Change password
        </h2>
        <Card.Description>You stay logged in here. Everywhere else you will have to log in again.</Card.Description>
      </Card.Header>
      <Card.Content onInput={clearSuccess} onInvalid={clearSuccess}>
        <Form
          aria-labelledby="change-password-heading"
          className="flex flex-col gap-4"
          validationErrors={errors.fields}
          onSubmit={onSubmit}
        >
          {/* Tells password managers which saved login to update. */}
          <input hidden readOnly autoComplete="username" value={login} />
          <PasswordField
            name="currentPassword"
            label="Current password"
            autoComplete="current-password"
            isReadOnly={change.isPending}
            validate={(v) => (v ? null : 'Enter your current password')}
          />
          <PasswordField
            name="newPassword"
            label="New password"
            autoComplete="new-password"
            description={`${MIN_PASSWORD} to ${MAX_PASSWORD} characters, different from the current one.`}
            isReadOnly={change.isPending}
            onChange={setNewPassword}
            validate={(v) => (v ? passwordLengthError(v) : 'Enter a new password')}
          />
          <PasswordField
            name="repeatedPassword"
            label="Repeat new password"
            autoComplete="new-password"
            isReadOnly={change.isPending}
            onChange={setRepeated}
            validate={(v) => {
              if (!v) return 'Repeat the new password'
              return v === newPassword ? null : "Passwords don't match"
            }}
            // A field's message only changes when that field does. This hides the mismatch once the other one is fixed.
            isInvalid={repeated && repeated === newPassword ? false : undefined}
          />

          {errors.form && (
            <p role="alert" className="text-sm text-danger">
              {errors.form}
            </p>
          )}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Button type="submit" className="min-h-11 w-full sm:w-auto" isPending={change.isPending}>
              {({ isPending }) => (
                <>
                  {isPending && <Spinner color="current" size="sm" />}
                  {isPending ? 'Changing…' : 'Change password'}
                </>
              )}
            </Button>
            {/* Always mounted, so screen readers announce the message when it appears. */}
            <p role="status" className="text-sm text-muted">
              {change.isSuccess && 'Password changed.'}
            </p>
          </div>
        </Form>
      </Card.Content>
    </Card>
  )
}
