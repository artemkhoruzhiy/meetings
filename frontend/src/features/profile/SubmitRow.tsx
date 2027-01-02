import { Button, Spinner } from '@heroui/react'

interface SubmitRowProps {
  /** A failure that belongs to the whole form. */
  error?: string
  isPending: boolean
  label: string
  pendingLabel: string
  /** Shown next to the button after a successful save. */
  success: string | false
}

/** The end of every form on the profile page: the form's error, the submit button and the success message. */
export function SubmitRow({ error, isPending, label, pendingLabel, success }: SubmitRowProps) {
  return (
    <>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="submit" className="min-h-11 w-full sm:w-auto" isPending={isPending}>
          {isPending && <Spinner color="current" size="sm" />}
          {isPending ? pendingLabel : label}
        </Button>
        {/* Always mounted, so screen readers announce the message when it appears. */}
        <p role="status" className="text-sm text-muted">
          {success}
        </p>
      </div>
    </>
  )
}
