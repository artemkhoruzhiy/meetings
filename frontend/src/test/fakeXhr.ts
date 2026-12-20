/**
 * A stand-in for XMLHttpRequest, since jsdom fires no upload progress events. Install it with
 * `vi.stubGlobal('XMLHttpRequest', FakeXhr)` and call `FakeXhr.reset()` in `beforeEach`. Each request is kept in
 * `FakeXhr.requests`; the test drives it with `progress()` and `respond()`.
 */
export class FakeXhr {
  static requests: FakeXhr[] = []

  static reset() {
    FakeXhr.requests = []
  }

  method = ''
  url = ''
  headers: Record<string, string> = {}
  body: Document | XMLHttpRequestBodyInit | null = null
  status = 0
  statusText = ''
  responseText = ''
  upload: { onprogress: ((e: Pick<ProgressEvent, 'lengthComputable' | 'loaded' | 'total'>) => void) | null } = {
    onprogress: null,
  }
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  onabort: (() => void) | null = null

  constructor() {
    FakeXhr.requests.push(this)
  }

  open(method: string, url: string) {
    this.method = method
    this.url = url
  }

  setRequestHeader(name: string, value: string) {
    this.headers[name] = value
  }

  send(body: Document | XMLHttpRequestBodyInit | null) {
    this.body = body
  }

  abort() {
    this.onabort?.()
  }

  /** The uploaded file, when the body is a form with a `file` part. */
  get file(): File | null {
    return this.body instanceof FormData ? (this.body.get('file') as File) : null
  }

  progress(loaded: number, total: number) {
    this.upload.onprogress?.({ lengthComputable: true, loaded, total })
  }

  respond(status: number, body: unknown) {
    this.status = status
    this.responseText = JSON.stringify(body)
    this.onload?.()
  }

  fail() {
    this.onerror?.()
  }
}
