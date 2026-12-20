import { onTestFinished } from 'vitest'

/**
 * Stubs what `saveFile` needs from the browser, since jsdom has no blob URLs and doesn't download on click. Returns
 * the files saved during the test, in order. The click spy is restored when the test finishes.
 */
export function stubBlobDownload() {
  const saved: { name: string; href: string }[] = []
  class BlobUrl extends URL {
    static createObjectURL = vi.fn(() => 'blob:stub')
    static revokeObjectURL = vi.fn()
  }
  vi.stubGlobal('URL', BlobUrl)
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    saved.push({ name: this.download, href: this.href })
  })
  onTestFinished(() => click.mockRestore())
  return saved
}
