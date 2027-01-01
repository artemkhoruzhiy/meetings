import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
  type SetStateAction,
} from 'react'
import { Button, Label, Modal, Slider, Spinner } from '@heroui/react'
import { ApiError } from '@/api/client'
import { useUploadAvatar } from '@/api/profile'
import { toFormErrors } from '@/lib/formErrors'
import { largestCrop, MAX_ZOOM, movePicture, zoomOf, zoomTo, type Crop } from './crop'

/** The side of the uploaded picture in pixels, the largest the backend stores. */
const AVATAR_SIDE = 512

/**
 * Lets the user pick the square of a picture that becomes their avatar, and uploads it. The crop area is a canvas
 * holding exactly what gets uploaded, so what the user sees is what is saved.
 */
export function CropDialog({
  picture,
  onClose,
  onSaved,
}: {
  picture: ImageBitmap
  onClose: () => void
  onSaved: () => void
}) {
  const [crop, setCrop] = useState(() => largestCrop(picture))
  const canvas = useRef<HTMLCanvasElement>(null)
  const upload = useUploadAvatar()
  const error = toFormErrors(upload.error).form

  return (
    // An upload can't be taken back, so the dialog stays open until it is done.
    <Modal.Backdrop isOpen onOpenChange={(isOpen) => !isOpen && !upload.isPending && onClose()}>
      <Modal.Container scroll="inside">
        <Modal.Dialog className="sm:max-w-sm">
          <Modal.CloseTrigger className="max-sm:size-11" />
          <Modal.Header>
            <Modal.Heading>Crop your photo</Modal.Heading>
          </Modal.Header>
          <Modal.Body className="mt-5 space-y-4">
            {/* What is being uploaded no longer changes. */}
            <div inert={upload.isPending} className="space-y-4 pb-3">
              <CropArea ref={canvas} picture={picture} crop={crop} onCrop={setCrop} />
              <Slider
                minValue={1}
                maxValue={MAX_ZOOM}
                step={0.1}
                formatOptions={{ style: 'percent' }}
                value={zoomOf(picture, crop)}
                onChange={(zoom) => setCrop((current) => zoomTo(picture, current, zoom as number))}
              >
                <Label>Zoom</Label>
                <Slider.Output />
                {/* The pseudo-element makes the track 44px high for fingers; pb-3 above makes room for it. */}
                <Slider.Track className="before:absolute before:inset-x-0 before:-inset-y-3">
                  <Slider.Fill />
                  <Slider.Thumb />
                </Slider.Track>
              </Slider>
            </div>
            {error && (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}
          </Modal.Body>
          <Modal.Footer>
            <Button slot="close" variant="tertiary" className="max-sm:min-h-11" isDisabled={upload.isPending}>
              Cancel
            </Button>
            <Button
              className="max-sm:min-h-11"
              isPending={upload.isPending}
              onPress={() => upload.mutate(toPng(canvas.current!), { onSuccess: onSaved })}
            >
              {upload.isPending && <Spinner color="current" size="sm" />}
              {upload.isPending ? 'Saving…' : 'Save'}
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  )
}

function toPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) =>
      blob ? resolve(blob) : reject(new ApiError(0, "This picture can't be saved. Choose another one.")),
    ),
  )
}

/** How far one press of an arrow key moves the picture, as a fraction of the crop area. */
const KEY_STEP = 0.05

const ARROW_KEYS: Record<string, [dx: number, dy: number]> = {
  ArrowLeft: [-KEY_STEP, 0],
  ArrowRight: [KEY_STEP, 0],
  ArrowUp: [0, -KEY_STEP],
  ArrowDown: [0, KEY_STEP],
}

interface Point {
  x: number
  y: number
}

/** Where the pointers are together: the middle between the first two, and how far apart those are (0 for one). */
function gesture(pointers: Map<number, Point>) {
  const [first, second = first] = pointers.values()
  return {
    x: (first.x + second.x) / 2,
    y: (first.y + second.y) / 2,
    spread: Math.hypot(first.x - second.x, first.y - second.y),
  }
}

/** A press that stays within this many CSS pixels of where it began is a click, not a drag. */
const CLICK_TOLERANCE = 4

/**
 * Shows the crop. Dragging or the arrow keys move the picture, and two fingers also zoom it. A click moves the clicked
 * point to the middle, for users who can't drag.
 */
function CropArea({
  ref,
  picture,
  crop,
  onCrop,
}: {
  ref: RefObject<HTMLCanvasElement | null>
  picture: ImageBitmap
  crop: Crop
  onCrop: Dispatch<SetStateAction<Crop>>
}) {
  const pointers = useRef(new Map<number, Point>())
  const pressedAt = useRef<Point>({ x: 0, y: 0 })
  const dragged = useRef(false)
  const hintId = useId()

  useLayoutEffect(() => {
    const context = ref.current!.getContext('2d')!
    context.clearRect(0, 0, AVATAR_SIDE, AVATAR_SIDE)
    context.imageSmoothingQuality = 'high'
    context.drawImage(picture, crop.x, crop.y, crop.size, crop.size, 0, 0, AVATAR_SIDE, AVATAR_SIDE)
  }, [ref, picture, crop])

  function onPointerDown(e: PointerEvent<HTMLCanvasElement>) {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    pressedAt.current = { x: e.clientX, y: e.clientY }
    pointers.current.set(e.pointerId, pressedAt.current)
    dragged.current = pointers.current.size > 1
  }

  function onPointerMove(e: PointerEvent<HTMLCanvasElement>) {
    if (!pointers.current.has(e.pointerId)) return
    const { x, y } = pressedAt.current
    if (Math.hypot(e.clientX - x, e.clientY - y) > CLICK_TOLERANCE) dragged.current = true
    const before = gesture(pointers.current)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const after = gesture(pointers.current)
    const side = e.currentTarget.clientWidth
    onCrop((current) => {
      const moved = movePicture(picture, current, (after.x - before.x) / side, (after.y - before.y) / side)
      if (before.spread === 0) return moved
      return zoomTo(picture, moved, (zoomOf(picture, moved) * after.spread) / before.spread)
    })
  }

  function onClick(e: MouseEvent<HTMLCanvasElement>) {
    // The browser also reports a click at the end of a drag.
    if (dragged.current) return
    const area = e.currentTarget.getBoundingClientRect()
    const dx = 0.5 - (e.clientX - area.left) / area.width
    const dy = 0.5 - (e.clientY - area.top) / area.height
    onCrop((current) => movePicture(picture, current, dx, dy))
  }

  function onKeyDown(e: KeyboardEvent) {
    const step = ARROW_KEYS[e.key]
    if (!step) return
    // Otherwise the arrow keys would also scroll the dialog.
    e.preventDefault()
    onCrop((current) => movePicture(picture, current, ...step))
  }

  return (
    <div className="space-y-2">
      <div className="relative mx-auto max-w-[50dvh]">
        <canvas
          ref={ref}
          width={AVATAR_SIDE}
          height={AVATAR_SIDE}
          // Screen readers then pass the arrow keys on instead of using them to read.
          role="application"
          aria-label="Photo"
          aria-describedby={hintId}
          tabIndex={0}
          className="block aspect-square w-full cursor-grab touch-none rounded-xl bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus active:cursor-grabbing"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          // Fires however a pointer ends: lifted, cancelled or taken over by the browser.
          onLostPointerCapture={(e) => pointers.current.delete(e.pointerId)}
          onClick={onClick}
          onKeyDown={onKeyDown}
        />
        {/* The app shows avatars round, so dim the corners. */}
        <div className="pointer-events-none absolute inset-0 rounded-xl bg-[radial-gradient(circle_closest-side,transparent_99%,rgb(0_0_0/0.45))]" />
      </div>
      <p id={hintId}>Drag the photo or use the arrow keys to move it. Click a point to centre it.</p>
    </div>
  )
}
