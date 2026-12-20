/** Saves a blob through the browser's download prompt, under the given file name. */
export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  // Some browsers start reading the blob only after click() returns, so don't revoke it straight away.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
