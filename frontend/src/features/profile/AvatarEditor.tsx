import { useEffect, useRef, useState } from 'react'
import { AlertDialog, Button, Spinner } from '@heroui/react'
import { FileTrigger } from 'react-aria-components'
import type { User } from '@/api/auth'
import { useRemoveAvatar } from '@/api/profile'
import { toFormErrors } from '@/lib/formErrors'
import { UserAvatar } from '@/lib/UserAvatar'
import { CropDialog } from './CropDialog'
import { AVATAR_TYPES, NOT_A_PICTURE, rejectionReason } from './validateAvatar'

/** The avatar with buttons to upload (or replace) and remove it. A chosen picture is cropped before it is uploaded. */
export function AvatarEditor({ user }: { user: User }) {
  const [picture, setPicture] = useState<ImageBitmap | null>(null)
  const [confirming, setConfirming] = useState(false)
  // How the last action ended: at most one of the two is set.
  const [{ error, done }, setOutcome] = useState<{ error?: string; done?: string }>({})
  const remove = useRemoveAvatar()
  const uploadButton = useRef<HTMLButtonElement>(null)

  // Removing the avatar takes the "Remove" button away, and the confirmation would have given the focus back to it.
  // Move the focus to the button that is left, unless the user has moved it on meanwhile.
  const removed = remove.isSuccess && user.avatarId === null
  useEffect(() => {
    const focused = document.activeElement
    if (removed && (focused === document.body || focused?.closest('[role=alertdialog]'))) uploadButton.current?.focus()
  }, [removed])

  async function choose(file: File) {
    setOutcome({})
    const reason = rejectionReason(file)
    // Decoding fails for content that isn't a picture, whatever the file is called. It also turns a photo upright.
    const decoded = reason ? null : await createImageBitmap(file).catch(() => null)
    if (decoded) setPicture(decoded)
    else setOutcome({ error: reason ?? NOT_A_PICTURE })
  }

  function removeAvatar() {
    setConfirming(false)
    setOutcome({})
    remove.mutate(undefined, {
      onSuccess: () => setOutcome({ done: 'Photo removed.' }),
      onError: (e) => setOutcome({ error: toFormErrors(e).form }),
    })
  }

  return (
    <div role="group" aria-label="Photo" className="flex items-start gap-4">
      <UserAvatar large user={user} alt="Your avatar" />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap gap-2">
          <FileTrigger acceptedFileTypes={AVATAR_TYPES} onSelect={(files) => files?.[0] && choose(files[0])}>
            <Button ref={uploadButton} variant="secondary" className="min-h-11 sm:min-h-10">
              {user.avatarId ? 'Replace photo' : 'Upload photo'}
            </Button>
          </FileTrigger>
          {user.avatarId && (
            <Button
              variant="danger-soft"
              className="min-h-11 sm:min-h-10"
              isPending={remove.isPending}
              onPress={() => setConfirming(true)}
            >
              {remove.isPending && <Spinner color="current" size="sm" />}
              Remove
            </Button>
          )}
        </div>
        <p className="text-sm text-muted">JPEG, PNG or WebP, up to 5&nbsp;MB.</p>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        {/* Always mounted, so screen readers announce the message when it appears. */}
        <p role="status" className="text-sm text-muted empty:hidden">
          {done}
        </p>
      </div>

      {picture && (
        <CropDialog
          picture={picture}
          onClose={() => setPicture(null)}
          onSaved={() => {
            setPicture(null)
            setOutcome({ done: 'Photo saved.' })
          }}
        />
      )}

      <AlertDialog.Backdrop isOpen={confirming} onOpenChange={setConfirming}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="sm:max-w-sm">
            <AlertDialog.Header>
              <AlertDialog.Icon status="danger" />
              <AlertDialog.Heading>Remove your photo?</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>It will be deleted for good, and your initials will be shown instead.</p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button slot="close" variant="tertiary" className="max-sm:min-h-11">
                Cancel
              </Button>
              <Button variant="danger" className="max-sm:min-h-11" onPress={removeAvatar}>
                Remove
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </div>
  )
}
