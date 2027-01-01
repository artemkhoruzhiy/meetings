import { largestCrop, MAX_ZOOM, movePicture, zoomOf, zoomTo } from './crop'

const landscape = { width: 800, height: 600 }
const portrait = { width: 300, height: 900 }

test('starts with the largest square in the middle', () => {
  expect(largestCrop(landscape)).toEqual({ x: 100, y: 0, size: 600 })
  expect(largestCrop(portrait)).toEqual({ x: 0, y: 300, size: 300 })
  expect(zoomOf(landscape, largestCrop(landscape))).toBe(1)
})

test('moving the picture to the right brings its left side into the crop', () => {
  expect(movePicture(landscape, largestCrop(landscape), 0.1, 0)).toEqual({ x: 40, y: 0, size: 600 })
  expect(movePicture(portrait, largestCrop(portrait), 0, -0.5)).toEqual({ x: 0, y: 450, size: 300 })
})

test('the crop stops at the edges of the picture', () => {
  const crop = largestCrop(landscape)

  expect(movePicture(landscape, crop, 5, 5)).toEqual({ x: 0, y: 0, size: 600 })
  expect(movePicture(landscape, crop, -5, -5)).toEqual({ x: 200, y: 0, size: 600 })
})

test('zooms around the middle of the crop', () => {
  const zoomed = zoomTo(landscape, largestCrop(landscape), 2)

  expect(zoomed).toEqual({ x: 250, y: 150, size: 300 })
  expect(zoomOf(landscape, zoomed)).toBe(2)
  expect(zoomTo(landscape, zoomed, 1)).toEqual(largestCrop(landscape))
})

test('zooming out next to an edge keeps the crop inside the picture', () => {
  const corner = movePicture(landscape, zoomTo(landscape, largestCrop(landscape), 4), 9, 9)
  expect(corner).toEqual({ x: 0, y: 0, size: 150 })

  expect(zoomTo(landscape, corner, 1)).toEqual({ x: 0, y: 0, size: 600 })
})

test('the zoom stays between 1 and the maximum', () => {
  const crop = largestCrop(landscape)

  expect(zoomOf(landscape, zoomTo(landscape, crop, 0.2))).toBe(1)
  expect(zoomOf(landscape, zoomTo(landscape, crop, 99))).toBe(MAX_ZOOM)
})
