import { useEffect, useRef, useState } from 'react'
import { Button, Spinner } from '@heroui/react'
import { FileTrigger } from 'react-aria-components'
import type { User } from '@/api/auth'
import { useRemoveAvatar } from '@/api/profile'
import { ConfirmDialog } from '@/lib/ConfirmDialog'
import { toFormErrors } from '@/lib/formErrors'
import { UserAvatar } from '@/lib/UserAvatar'
import { CropDialog } from './CropDialog'
import { AVATAR_TYPES, AVATAR_TYPES_AND_LIMIT, NOT_A_PICTURE, rejectionReason } from './validateAvatar'

/** The avatar with buttons to upload (or replace) and remove it. A chosen picture is cropped before it is uploaded. */
export function AvatarEditor({ user }: { user: User }) {
  const [picture, setPicture] = useState<ImageBitmap | null>(null)
  const [decoding, setDecoding] = useState(false)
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
    setDecoding(true)
    const decoded = reason ? null : await createImageBitmap(file).catch(() => null)
    setDecoding(false)
    if (decoded) setPicture(decoded)
    else setOutcome({ error: reason ?? NOT_A_PICTURE })
  }

  function closeCrop() {
    // A decoded photo can take over 100 MB, so don't leave it to the garbage collector.
    picture?.close()
    setPicture(null)
  }

  function removeAvatar() {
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
            <Button ref={uploadButton} variant="secondary" className="min-h-11 sm:min-h-10" isPending={decoding}>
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
        <p className="text-sm text-muted">{AVATAR_TYPES_AND_LIMIT}</p>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        {/* Always mounted, so screen readers announce the message when it appears. */}
        <p role="status" className="text-sm text-muted">
          {done}
        </p>
      </div>

      {picture && (
        <CropDialog
          picture={picture}
          onClose={closeCrop}
          onSaved={() => {
            closeCrop()
            setOutcome({ done: 'Photo saved.' })
          }}
        />
      )}

      <ConfirmDialog
        isOpen={confirming}
        onOpenChange={setConfirming}
        heading="Remove your photo?"
        confirmLabel="Remove"
        onConfirm={removeAvatar}
      >
        It will be deleted for good, and your initials will be shown instead.
      </ConfirmDialog>
    </div>
  )
}
