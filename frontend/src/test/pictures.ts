import { onTestFinished } from 'vitest'

/**
 * Stubs what showing and cropping pictures needs from the browser, since jsdom decodes no images and has no canvas.
 * Every `<img>` counts as loaded, and every file decodes to a picture of the given size. Returns the spy on the
 * canvas's `drawImage`, whose arguments 1 to 4 are the cropped area: x, y, width and height.
 */
export function stubPictures({ width, height }: { width: number; height: number }) {
  const drawImage = vi.fn()
  const spies = [
    vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true),
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(1),
    vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue({ clearRect: vi.fn(), drawImage } as unknown as RenderingContext),
    vi
      .spyOn(HTMLCanvasElement.prototype, 'toBlob')
      .mockImplementation((done) => done(new Blob(['cropped'], { type: 'image/png' }))),
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300),
  ]
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => ({ width, height, close: vi.fn() })),
  )
  HTMLElement.prototype.setPointerCapture ??= () => {}
  onTestFinished(() => spies.forEach((spy) => spy.mockRestore()))
  return drawImage
}
