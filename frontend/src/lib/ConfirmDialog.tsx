import type { ReactNode } from 'react'
import { AlertDialog, Button } from '@heroui/react'

/** Asks the user to confirm something that can't be undone. The children say what will happen. */
export function ConfirmDialog({
  isOpen,
  onOpenChange,
  heading,
  confirmLabel,
  onConfirm,
  children,
}: {
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  heading: string
  confirmLabel: string
  /** Called once the dialog has been told to close. */
  onConfirm: () => void
  children: ReactNode
}) {
  return (
    <AlertDialog.Backdrop isOpen={isOpen} onOpenChange={onOpenChange}>
      <AlertDialog.Container>
        <AlertDialog.Dialog className="sm:max-w-sm">
          <AlertDialog.Header>
            <AlertDialog.Icon status="danger" />
            <AlertDialog.Heading>{heading}</AlertDialog.Heading>
          </AlertDialog.Header>
          <AlertDialog.Body>
            <p className="wrap-anywhere">{children}</p>
          </AlertDialog.Body>
          <AlertDialog.Footer>
            <Button slot="close" variant="tertiary" className="max-sm:min-h-11">
              Cancel
            </Button>
            <Button
              variant="danger"
              className="max-sm:min-h-11"
              onPress={() => {
                onOpenChange(false)
                onConfirm()
              }}
            >
              {confirmLabel}
            </Button>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  )
}
