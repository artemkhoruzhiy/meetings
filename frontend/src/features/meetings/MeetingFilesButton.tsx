import { useRef, useState } from 'react'
import { AlertDialog, Alert, Button, Chip, Label, Link, Modal, ProgressBar, Skeleton } from '@heroui/react'
import { DropZone, FileTrigger, isFileDropItem } from 'react-aria-components'
import type { Meeting } from '@/api/meetings'
import {
  useDeleteMeetingFile,
  useDownloadMeetingFile,
  useFileUploads,
  useMeetingFiles,
  type FileUpload,
  type MeetingFile,
  type MeetingFileKind,
  type MeetingFileStatus,
} from '@/api/meetingFiles'
import { formatContentType, formatDuration, formatFileSize, formatPageCount, formatUploadedAt } from './formatFile'
import { rejectionReason } from './validateFile'

/** Controls get at least 44px of height on phones; the desktop sizes stay compact. */
const TOUCH_TARGET = 'max-sm:min-h-11'

/**
 * The "Files" button on a meeting row and the dialog it opens. Uploads belong to the button rather than the dialog,
 * so they keep going, and their progress shows again, when the dialog is closed and reopened.
 */
export function MeetingFilesButton({ meeting }: { meeting: Meeting }) {
  const { uploads, upload, dismiss } = useFileUploads(meeting.id)
  const uploading = uploads.some((u) => u.state !== 'failed')
  const [rejected, setRejected] = useState<Rejection[]>([])
  const nextRejection = useRef(1)

  /** Uploads the acceptable files and lists the others with the reason, so one bad file doesn't block the rest. */
  function addFiles(files: File[]) {
    const accepted: File[] = []
    const refused: Rejection[] = []
    for (const file of files) {
      const reason = rejectionReason(file)
      if (reason) refused.push({ id: nextRejection.current++, name: file.name, reason })
      else accepted.push(file)
    }
    if (refused.length > 0) setRejected((current) => [...current, ...refused])
    if (accepted.length > 0) upload(accepted)
  }

  return (
    <Modal>
      <Button
        variant="secondary"
        size="sm"
        aria-label={`Files for ${meeting.title}`}
        className={`shrink-0 ${TOUCH_TARGET}`}
      >
        Files{uploading && <span className="text-xs text-muted">· uploading</span>}
      </Button>
      <Modal.Backdrop>
        <Modal.Container scroll="inside">
          <Modal.Dialog className="sm:max-w-lg">
            <Modal.CloseTrigger className="max-sm:size-11" />
            <Modal.Header>
              <Modal.Heading>Files</Modal.Heading>
              <p className="text-sm break-words text-muted">{meeting.title}</p>
            </Modal.Header>
            <Modal.Body className="space-y-5">
              <UploadArea onFiles={addFiles} />
              {rejected.length > 0 && (
                <RejectedList
                  rejected={rejected}
                  onDismiss={(id) => setRejected((current) => current.filter((r) => r.id !== id))}
                />
              )}
              {uploads.length > 0 && <UploadList uploads={uploads} onDismiss={dismiss} />}
              <FileList meetingId={meeting.id} />
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  )
}

/** A selected file that was not uploaded, and why. */
interface Rejection {
  id: number
  name: string
  reason: string
}

function RejectedList({ rejected, onDismiss }: { rejected: Rejection[]; onDismiss: (id: number) => void }) {
  return (
    <section aria-label="Rejected files">
      <ul className="space-y-3">
        {rejected.map((r) => (
          <li key={r.id}>
            <Alert status="warning" role="alert">
              <Alert.Indicator />
              <Alert.Content className="min-w-0">
                <Alert.Title className="wrap-anywhere">Didn't upload {r.name}</Alert.Title>
                <Alert.Description>{r.reason}</Alert.Description>
              </Alert.Content>
              <Button variant="tertiary" size="sm" className={TOUCH_TARGET} onPress={() => onDismiss(r.id)}>
                Dismiss
              </Button>
            </Alert>
          </li>
        ))}
      </ul>
    </section>
  )
}

function UploadArea({ onFiles }: { onFiles: (files: File[]) => void }) {
  return (
    <DropZone
      aria-label="Upload files"
      // Dropped folders are skipped: only files upload.
      onDrop={async (e) => onFiles(await Promise.all(e.items.filter(isFileDropItem).map((item) => item.getFile())))}
      className={({ isDropTarget }) =>
        `flex flex-col items-center gap-3 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors ${
          isDropTarget ? 'border-accent bg-accent-soft' : 'border-field-border'
        }`
      }
    >
      <p className="text-sm text-muted">Drag files here, or</p>
      <FileTrigger allowsMultiple onSelect={(files) => files && onFiles([...files])}>
        <Button variant="primary" className={TOUCH_TARGET}>
          Choose files
        </Button>
      </FileTrigger>
    </DropZone>
  )
}

function UploadList({ uploads, onDismiss }: { uploads: FileUpload[]; onDismiss: (id: number) => void }) {
  return (
    <section aria-label="Uploads">
      <ul className="space-y-3">
        {uploads.map((u) => (
          <li key={u.id}>
            {u.state === 'failed' ? (
              <Alert status="danger" role="alert">
                <Alert.Indicator />
                <Alert.Content className="min-w-0">
                  <Alert.Title className="wrap-anywhere">Couldn't upload {u.name}</Alert.Title>
                  <Alert.Description>{u.error}</Alert.Description>
                </Alert.Content>
                <Button variant="tertiary" size="sm" className={TOUCH_TARGET} onPress={() => onDismiss(u.id)}>
                  Dismiss
                </Button>
              </Alert>
            ) : (
              <ProgressBar value={u.progress * 100} size="sm">
                <Label className="min-w-0 truncate">{u.name}</Label>
                <ProgressBar.Output>{u.state === 'queued' ? 'Waiting' : undefined}</ProgressBar.Output>
                <ProgressBar.Track>
                  <ProgressBar.Fill />
                </ProgressBar.Track>
              </ProgressBar>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

function FileList({ meetingId }: { meetingId: string }) {
  const { data: files, isPending, error } = useMeetingFiles(meetingId, { poll: true })
  const download = useDownloadMeetingFile(meetingId)
  const remove = useDeleteMeetingFile(meetingId)

  return (
    <section aria-labelledby={`files-${meetingId}`} className="space-y-2">
      <h3 id={`files-${meetingId}`} className="text-sm font-semibold text-foreground">
        Uploaded files
      </h3>
      {isPending ? (
        <div className="space-y-2" aria-label="Loading files">
          <Skeleton className="h-4 w-3/5 rounded-lg" />
          <Skeleton className="h-4 w-2/5 rounded-lg" />
        </div>
      ) : error ? (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Couldn't load the files</Alert.Title>
            <Alert.Description>{error.message}</Alert.Description>
          </Alert.Content>
        </Alert>
      ) : files.length === 0 ? (
        <p className="text-sm text-muted">No files yet.</p>
      ) : (
        <ul className="divide-y divide-separator">
          {files.map((f) => (
            <FileRow
              key={f.id}
              file={f}
              downloading={download.isPending && download.variables?.id === f.id}
              onDownload={() => download.mutate(f)}
              deleting={remove.isPending && remove.variables?.id === f.id}
              onDelete={() => remove.mutate(f)}
            />
          ))}
        </ul>
      )}
      {remove.error && (
        <Alert status="danger" role="alert">
          <Alert.Indicator />
          <Alert.Content className="min-w-0">
            <Alert.Title className="wrap-anywhere">Couldn't delete {remove.variables?.name}</Alert.Title>
            <Alert.Description>{remove.error.message}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}
      {download.error && (
        <Alert status="danger" role="alert">
          <Alert.Indicator />
          <Alert.Content className="min-w-0">
            <Alert.Title className="wrap-anywhere">Couldn't download {download.variables?.name}</Alert.Title>
            <Alert.Description>{download.error.message}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}
    </section>
  )
}

function FileRow({
  file,
  downloading,
  onDownload,
  deleting,
  onDelete,
}: {
  file: MeetingFile
  downloading: boolean
  onDownload: () => void
  deleting: boolean
  onDelete: () => void
}) {
  const [confirming, setConfirming] = useState(false)
  return (
    <li className="flex items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        <Link
          onPress={onDownload}
          aria-label={`Download ${file.name}`}
          className={`text-left font-medium wrap-anywhere underline decoration-1 underline-offset-4 hover:decoration-2 ${TOUCH_TARGET} max-sm:inline-flex max-sm:items-center`}
        >
          {file.name}
        </Link>
        <p className="text-sm text-muted tabular-nums">
          {formatFileSize(file.size)} · <time dateTime={file.uploadedAt}>{formatUploadedAt(file.uploadedAt)}</time>
          {file.kind && ` · ${KIND_LABEL[file.kind]}`}
          {file.status === 'READY' &&
            metadata(file)
              .map((m) => ` · ${m}`)
              .join('')}
          {downloading && ' · Downloading…'}
          {deleting && ' · Deleting…'}
        </p>
        {file.status === 'FAILED' && file.failureReason && (
          <p className="text-sm text-danger wrap-anywhere">{file.failureReason}</p>
        )}
      </div>
      <StatusChip status={file.status} />
      <Button
        variant="danger-soft"
        size="sm"
        aria-label={`Delete ${file.name}`}
        isDisabled={deleting}
        className={`shrink-0 ${TOUCH_TARGET}`}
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
                <AlertDialog.Heading>Delete this file?</AlertDialog.Heading>
              </AlertDialog.Header>
              <AlertDialog.Body>
                <p className="wrap-anywhere">{file.name} will be deleted for good.</p>
              </AlertDialog.Body>
              <AlertDialog.Footer>
                <Button slot="close" variant="tertiary" className={TOUCH_TARGET}>
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  className={TOUCH_TARGET}
                  onPress={() => {
                    setConfirming(false)
                    onDelete()
                  }}
                >
                  Delete file
                </Button>
              </AlertDialog.Footer>
            </AlertDialog.Dialog>
          </AlertDialog.Container>
        </AlertDialog.Backdrop>
      </AlertDialog>
    </li>
  )
}

/** What a READY file's bytes revealed: its type, a recording's length and a PDF's page count. */
function metadata(file: MeetingFile): string[] {
  const parts: string[] = []
  if (file.detectedContentType) parts.push(formatContentType(file.detectedContentType))
  if (file.durationMs !== null) parts.push(formatDuration(file.durationMs))
  if (file.pageCount !== null) parts.push(formatPageCount(file.pageCount))
  return parts
}

const KIND_LABEL = { RECORDING: 'Recording', MATERIAL: 'Material' } as const satisfies Record<MeetingFileKind, string>

const STATUS = {
  PROCESSING: { label: 'Processing', color: 'warning' },
  READY: { label: 'Ready', color: 'success' },
  FAILED: { label: 'Failed', color: 'danger' },
} as const satisfies Record<MeetingFileStatus, { label: string; color: string }>

function StatusChip({ status }: { status: MeetingFileStatus }) {
  const { label, color } = STATUS[status]
  return (
    <Chip size="sm" variant="soft" color={color} className="shrink-0">
      {label}
    </Chip>
  )
}
