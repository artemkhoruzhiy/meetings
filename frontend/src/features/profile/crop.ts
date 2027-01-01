/** A picture's dimensions in pixels. */
export interface PictureSize {
  width: number
  height: number
}

/** The square of a picture that becomes the avatar, in the picture's pixels. It never reaches outside the picture. */
export interface Crop {
  x: number
  y: number
  size: number
}

export const MAX_ZOOM = 4

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

const shortSide = (picture: PictureSize) => Math.min(picture.width, picture.height)

/** The largest square, from the middle of the picture. This is a zoom of 1. */
export function largestCrop(picture: PictureSize): Crop {
  const size = shortSide(picture)
  return { x: (picture.width - size) / 2, y: (picture.height - size) / 2, size }
}

/** How far the crop is zoomed in, from 1 to `MAX_ZOOM`. */
export const zoomOf = (picture: PictureSize, crop: Crop) => shortSide(picture) / crop.size

/**
 * Moves the picture under the crop area, as dragging it does: a positive `dx` moves the picture to the right, so the
 * crop takes in more of its left. The distances are fractions of the crop area's side, whatever its size on screen.
 */
export function movePicture(picture: PictureSize, crop: Crop, dx: number, dy: number): Crop {
  return {
    x: clamp(crop.x - dx * crop.size, 0, picture.width - crop.size),
    y: clamp(crop.y - dy * crop.size, 0, picture.height - crop.size),
    size: crop.size,
  }
}

/** Zooms around the middle of the crop area, or as near to it as the picture's edges allow. */
export function zoomTo(picture: PictureSize, crop: Crop, zoom: number): Crop {
  const size = shortSide(picture) / clamp(zoom, 1, MAX_ZOOM)
  const inset = (crop.size - size) / 2
  return movePicture(picture, { x: crop.x + inset, y: crop.y + inset, size }, 0, 0)
}
